import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'

function buildSnapshot(instrumentVersion, questions) {
  return {
    instrumentVersion,
    questions: questions.map((question) => ({
      id: question.id,
      questionCode: question.question_code,
      questionText: question.question_text,
      categoryId: question.category_id,
      categoryName: question.category_name,
      questionType: question.question_type,
      weight: Number(question.weight),
      isReverse: Boolean(question.is_reverse),
      recommendationText: question.recommendation_text || null
    })),
    scale: { minimum: 1, maximum: 5 },
    normalizationFormula:
      'reverse: 6 - rawScore; direct: rawScore; weightedPercentage: SUM(normalizedScore * weight) / SUM(5 * weight) * 100',
    riskBoundaries: { highBelow: 60, mediumBelow: 80, low: '80 and above' },
    recommendationVersion: 1
  }
}

export function calculateDynamicScore(configuredQuestions, answers) {
  if (!Array.isArray(configuredQuestions) || !configuredQuestions.length) {
    throw new ApiError(409, 'Assessment configuration is invalid.')
  }
  const byId = new Map(configuredQuestions.map((question) => [question.id, question]))
  let weightedScore = 0
  let maximumScore = 0
  for (const answer of answers) {
    const question = byId.get(answer.questionId)
    if (!question) throw new ApiError(400, 'An assessment answer is not in the configured version.')
    const weight = Number(question.weight)
    if (!Number.isFinite(weight) || weight < 0) throw new ApiError(409, 'Assessment weight configuration is invalid.')
    if (answer.rawScore < 1 || answer.rawScore > 5) throw new ApiError(400, 'Raw scores must be from 1 to 5.')
    const normalized = question.isReverse ? 6 - answer.rawScore : answer.rawScore
    weightedScore += normalized * weight
    maximumScore += 5 * weight
  }
  if (answers.length !== configuredQuestions.length || maximumScore <= 0) {
    throw new ApiError(400, 'Assessment answers must cover the configured questions with a positive denominator.')
  }
  const percentage = Math.round((weightedScore / maximumScore) * 1000) / 10
  return { percentage, riskLevel: percentage >= 80 ? 'Low' : percentage >= 60 ? 'Medium' : 'High' }
}

export async function getQuestions(userId) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query(
    `SELECT q.id, q.category_id, c.name AS category_name, q.question_code,
            q.question_text, q.question_type, q.weight, q.is_reverse, q.version,
            recommendation.recommendation_text
     FROM assessment_questions q
     JOIN assessment_categories c ON c.id = q.category_id
     LEFT JOIN LATERAL (
       SELECT recommendation_text
       FROM recommendations
       WHERE question_id = q.id
         AND is_active = TRUE
       ORDER BY priority, id
       LIMIT 1
     ) recommendation ON true
     WHERE q.is_active = TRUE
     ORDER BY q.id`
    )
    if (!result.rowCount) throw new ApiError(409, 'No active assessment questions are configured.')
    if (result.rows.some((question) => {
      const weight = Number(question.weight)
      return !Number.isFinite(weight) || weight < 0
    })) throw new ApiError(409, 'Assessment weight configuration is invalid.')
    const instrumentVersion = result.rows.reduce((max, question) => Math.max(max, Number(question.version || 1)), 1)
    const snapshot = buildSnapshot(instrumentVersion, result.rows)
    const attempt = await client.query(
      `INSERT INTO assessment_attempts
       (user_id, questionnaire_version, scoring_snapshot, expires_at)
       VALUES ($1, $2, $3::jsonb, CURRENT_TIMESTAMP + INTERVAL '2 hours')
       RETURNING id`,
      [userId, instrumentVersion, JSON.stringify(snapshot)]
    )
    await client.query('COMMIT')
    return { attemptId: attempt.rows[0].id, questionnaireVersion: instrumentVersion, questions: result.rows }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function createAssessment(userId, attemptId, answers) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const attempt = await client.query(
      `SELECT id, questionnaire_version, scoring_snapshot
       FROM assessment_attempts
       WHERE id = $1 AND user_id = $2
         AND completed_at IS NULL
         AND expires_at > CURRENT_TIMESTAMP
       FOR UPDATE`,
      [attemptId, userId]
    )
    if (!attempt.rowCount) throw new ApiError(410, 'Assessment attempt is invalid or has expired.')
    const snapshot = attempt.rows[0].scoring_snapshot
    const configuredQuestions = snapshot.questions || []
    if (!configuredQuestions.length) throw new ApiError(409, 'Assessment configuration is invalid.')
    const questionIds = answers.map((answer) => answer.questionId)
    const uniqueIds = [...new Set(questionIds)]
    const configuredIds = configuredQuestions.map((question) => question.id)
    if (uniqueIds.length !== configuredIds.length ||
        uniqueIds.some((id) => !configuredIds.includes(id))) {
      throw new ApiError(400, 'Answers must include exactly the questions from this assessment attempt.')
    }
    const byId = new Map(configuredQuestions.map((question) => [question.id, question]))
    let totalScore = 0
    const normalizedAnswers = answers.map((answer) => {
      const question = byId.get(answer.questionId)
      if (!question) throw new ApiError(400, 'An assessment answer is not in the configured version.')
      const weight = Number(question.weight)
      if (!Number.isFinite(weight) || weight < 0) throw new ApiError(409, 'Assessment weight configuration is invalid.')
      const normalized = question.isReverse ? 6 - answer.rawScore : answer.rawScore
      if (answer.rawScore < 1 || answer.rawScore > 5) throw new ApiError(400, 'Raw scores must be from 1 to 5.')
      totalScore += normalized * weight
      return { ...answer, normalized }
    })
    const maxScore = normalizedAnswers.reduce((sum, answer) => {
      return sum + Number(byId.get(answer.questionId).weight) * 5
    }, 0)
    const percentage = maxScore ? Math.round((totalScore / maxScore) * 1000) / 10 : 0
    const riskLevel = percentage >= 80 ? 'Low' : percentage >= 60 ? 'Medium' : 'High'

    const assessment = await client.query(
      `INSERT INTO assessments
       (user_id, total_score, risk_level, questionnaire_version, scoring_snapshot)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, user_id, total_score, risk_level, questionnaire_version, scoring_snapshot, completed_at, created_at`,
      [userId, percentage, riskLevel, attempt.rows[0].questionnaire_version, JSON.stringify(snapshot)]
    )
    const assessmentRow = assessment.rows[0]

    for (const answer of normalizedAnswers) {
      const question = byId.get(answer.questionId)
      await client.query(
        `INSERT INTO assessment_answers
         (assessment_id, question_id, raw_score, normalized_score,
          question_code, question_text, category_id, category_name,
          question_type, weight, is_reverse, recommendation_text, snapshot)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
        [assessmentRow.id, answer.questionId, answer.rawScore, answer.normalized,
         question.questionCode, question.questionText, question.categoryId, question.categoryName,
         question.questionType, question.weight, question.isReverse,
         question.recommendationText,
         JSON.stringify({
           questionId: answer.questionId,
           questionCode: question.questionCode,
           questionText: question.questionText,
           categoryId: question.categoryId,
           categoryName: question.categoryName,
           questionType: question.questionType,
           weight: question.weight,
           isReverse: question.isReverse,
           rawScore: answer.rawScore,
           normalizedScore: answer.normalized,
           recommendationText: question.recommendationText
         })]
      )
    }
    await client.query(
      'UPDATE assessment_attempts SET completed_at = CURRENT_TIMESTAMP WHERE id = $1',
      [attemptId]
    )
    await client.query('COMMIT')
    return { ...assessmentRow, answers: normalizedAnswers }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function getAssessmentHistory(userId) {
  const result = await pool.query(
    `SELECT id, total_score, risk_level, completed_at, created_at
     FROM assessments
     WHERE user_id = $1
     ORDER BY completed_at DESC`,
    [userId]
  )
  return result.rows
}

export async function getAssessmentDetail(userId, assessmentId) {
  const assessment = await pool.query(
    `SELECT id, total_score, risk_level, questionnaire_version, scoring_snapshot, completed_at, created_at
     FROM assessments WHERE id = $1 AND user_id = $2`,
    [assessmentId, userId]
  )
  if (!assessment.rowCount) throw new ApiError(404, 'Assessment not found.')

  const answers = await pool.query(
    `SELECT aa.question_id,
            aa.category_id,
            aa.category_name,
            aa.question_code,
            aa.question_text,
            aa.question_type,
            aa.weight,
            aa.is_reverse,
            aa.recommendation_text,
            aa.snapshot,
            aa.raw_score, aa.normalized_score
     FROM assessment_answers aa
     WHERE aa.assessment_id = $1
     ORDER BY aa.question_id`,
    [assessmentId]
  )
  return { ...assessment.rows[0], answers: answers.rows }
}
