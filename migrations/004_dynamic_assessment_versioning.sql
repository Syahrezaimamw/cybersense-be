BEGIN;

ALTER TABLE assessment_questions
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

UPDATE assessment_questions
SET is_active = TRUE
WHERE is_active IS NULL;

ALTER TABLE assessment_questions
  ALTER COLUMN is_active SET DEFAULT TRUE,
  ALTER COLUMN is_active SET NOT NULL,
  ALTER COLUMN version SET DEFAULT 1,
  ALTER COLUMN version SET NOT NULL;

ALTER TABLE assessments
  ADD COLUMN IF NOT EXISTS questionnaire_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS scoring_snapshot JSONB;

ALTER TABLE assessment_answers
  ADD COLUMN IF NOT EXISTS snapshot JSONB,
  ADD COLUMN IF NOT EXISTS question_code VARCHAR(100),
  ADD COLUMN IF NOT EXISTS question_text TEXT,
  ADD COLUMN IF NOT EXISTS category_id INTEGER,
  ADD COLUMN IF NOT EXISTS category_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS question_type VARCHAR(50),
  ADD COLUMN IF NOT EXISTS weight NUMERIC(12,4),
  ADD COLUMN IF NOT EXISTS is_reverse BOOLEAN,
  ADD COLUMN IF NOT EXISTS recommendation_text TEXT;

ALTER TABLE recommendations
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

UPDATE recommendations
SET is_active = TRUE
WHERE is_active IS NULL;

ALTER TABLE recommendations
  ALTER COLUMN is_active SET DEFAULT TRUE,
  ALTER COLUMN is_active SET NOT NULL,
  ALTER COLUMN version SET DEFAULT 1,
  ALTER COLUMN version SET NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT question_code
    FROM assessment_questions
    WHERE question_code IS NOT NULL
    GROUP BY question_code
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate assessment question codes prevent migration.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS assessment_questions_question_code_unique_idx
  ON assessment_questions(question_code)
  WHERE question_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS assessment_questions_active_idx
  ON assessment_questions(is_active, id);

CREATE INDEX IF NOT EXISTS recommendations_active_idx
  ON recommendations(is_active, priority, id);

UPDATE assessment_answers aa
SET
  question_code = COALESCE(aa.question_code, q.question_code),
  question_text = COALESCE(aa.question_text, q.question_text),
  category_id = COALESCE(aa.category_id, q.category_id),
  category_name = COALESCE(aa.category_name, c.name),
  question_type = COALESCE(aa.question_type, q.question_type),
  weight = COALESCE(aa.weight, q.weight),
  is_reverse = COALESCE(aa.is_reverse, q.is_reverse),
  recommendation_text = COALESCE(
    aa.recommendation_text,
    (SELECT r.recommendation_text
     FROM recommendations r
     WHERE r.question_id = q.id
     ORDER BY r.priority, r.id
     LIMIT 1)
  ),
  snapshot = COALESCE(
    aa.snapshot,
    jsonb_build_object(
      'questionId', aa.question_id,
      'questionCode', q.question_code,
      'questionText', q.question_text,
      'categoryId', q.category_id,
      'categoryName', c.name,
      'questionType', q.question_type,
      'weight', q.weight,
      'isReverse', q.is_reverse,
      'rawScore', aa.raw_score,
      'normalizedScore', aa.normalized_score,
      'recommendationText', (
        SELECT r.recommendation_text
        FROM recommendations r
        WHERE r.question_id = q.id
        ORDER BY r.priority, r.id
        LIMIT 1
      )
    )
  )
FROM assessment_questions q
LEFT JOIN assessment_categories c ON c.id = q.category_id
WHERE aa.question_id = q.id;

UPDATE assessments a
SET scoring_snapshot = COALESCE(
  a.scoring_snapshot,
  jsonb_build_object(
    'instrumentVersion', COALESCE(a.questionnaire_version, 1),
    'questions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', aa.question_id,
          'questionCode', aa.question_code,
          'questionText', aa.question_text,
          'categoryId', aa.category_id,
          'categoryName', aa.category_name,
          'questionType', aa.question_type,
          'weight', aa.weight,
          'isReverse', aa.is_reverse,
          'recommendationText', aa.recommendation_text
        )
        ORDER BY aa.question_id
      )
      FROM assessment_answers aa
      WHERE aa.assessment_id = a.id
    ), '[]'::jsonb),
    'scale', jsonb_build_object('minimum', 1, 'maximum', 5),
    'normalizationFormula', 'reverse: 6 - rawScore; direct: rawScore; weightedPercentage: SUM(normalizedScore * weight) / SUM(5 * weight) * 100',
    'riskBoundaries', jsonb_build_object('highBelow', 60, 'mediumBelow', 80, 'low', '80 and above'),
    'recommendationVersion', 1,
    'backfilled', true
  )
);

CREATE TABLE IF NOT EXISTS assessment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL REFERENCES users(id) ON DELETE CASCADE,
  questionnaire_version INTEGER NOT NULL,
  scoring_snapshot JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS assessment_attempts_expires_at_idx
  ON assessment_attempts(expires_at);

COMMIT;
