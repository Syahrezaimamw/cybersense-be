import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'

export async function getQuestions() {
  const result = await pool.query(
    `SELECT q.id, q.category_id, c.name AS category_name, q.question_code,
            q.question_text, q.question_type, q.weight, q.is_reverse,
            recommendation.recommendation_text
     FROM assessment_questions q
     JOIN assessment_categories c ON c.id = q.category_id
     LEFT JOIN LATERAL (
       SELECT recommendation_text
       FROM recommendations
       WHERE question_id = q.id
       ORDER BY priority, id
       LIMIT 1
     ) recommendation ON true
     ORDER BY q.id`
  )
  return result.rows
}

export async function createAssessment(userId, answers) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const questionIds = answers.map((answer) => answer.questionId)
    const uniqueIds = [...new Set(questionIds)]
    const questions = await client.query(
      'SELECT id, is_reverse, weight FROM assessment_questions WHERE id = ANY($1::int[])',
      [uniqueIds]
    )
    if (questions.rowCount !== uniqueIds.length) {
      throw new ApiError(400, 'One or more assessment questions are invalid.')
    }

    const byId = new Map(questions.rows.map((question) => [question.id, question]))
    let totalScore = 0
    const normalizedAnswers = answers.map((answer) => {
      const question = byId.get(answer.questionId)
      const normalized = question.is_reverse ? 6 - answer.rawScore : answer.rawScore
      totalScore += normalized * Number(question.weight)
      return { ...answer, normalized }
    })
    const maxScore = normalizedAnswers.reduce((sum, answer) => {
      return sum + Number(byId.get(answer.questionId).weight) * 5
    }, 0)
    const percentage = maxScore ? Math.round((totalScore / maxScore) * 1000) / 10 : 0
    const riskLevel = percentage >= 80 ? 'Low' : percentage >= 60 ? 'Medium' : 'High'

    const assessment = await client.query(
      `INSERT INTO assessments (user_id, total_score, risk_level)
       VALUES ($1, $2, $3)
       RETURNING id, user_id, total_score, risk_level, completed_at, created_at`,
      [userId, percentage, riskLevel]
    )
    const assessmentRow = assessment.rows[0]

    for (const answer of normalizedAnswers) {
      await client.query(
        `INSERT INTO assessment_answers
         (assessment_id, question_id, raw_score, normalized_score)
         VALUES ($1, $2, $3, $4)`,
        [assessmentRow.id, answer.questionId, answer.rawScore, answer.normalized]
      )
    }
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
    `SELECT id, total_score, risk_level, completed_at, created_at
     FROM assessments WHERE id = $1 AND user_id = $2`,
    [assessmentId, userId]
  )
  if (!assessment.rowCount) throw new ApiError(404, 'Assessment not found.')

  const answers = await pool.query(
    `SELECT aa.question_id, q.category_id, c.name AS category_name,
            q.question_code, q.question_text, q.weight, q.is_reverse,
            recommendation.recommendation_text,
            aa.raw_score, aa.normalized_score
     FROM assessment_answers aa
     JOIN assessment_questions q ON q.id = aa.question_id
     JOIN assessment_categories c ON c.id = q.category_id
     LEFT JOIN LATERAL (
       SELECT recommendation_text
       FROM recommendations
       WHERE question_id = q.id
       ORDER BY priority, id
       LIMIT 1
     ) recommendation ON true
     WHERE aa.assessment_id = $1
     ORDER BY q.id`,
    [assessmentId]
  )
  return { ...assessment.rows[0], answers: answers.rows }
}
