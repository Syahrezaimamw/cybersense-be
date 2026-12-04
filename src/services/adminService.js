import { pool } from "../config/database.js";
import { ApiError } from "../utils/ApiError.js";

export async function getOverview() {
  const [users, assessmentStats, riskLevels, categories, recentActivity] =
    await Promise.all([
      pool.query(
        `SELECT COUNT(*)::INTEGER AS total,
              COUNT(*) FILTER (WHERE email_verified)::INTEGER AS verified
       FROM users WHERE role = 'user'`,
      ),
      pool.query(
        `SELECT COUNT(*)::INTEGER AS total,
              COALESCE(ROUND(AVG(total_score)::NUMERIC, 1), 0) AS average_score,
              COUNT(*) FILTER (WHERE risk_level = 'High')::INTEGER AS high_risk
       FROM assessments`,
      ),
      pool.query(
        `SELECT risk_level, COUNT(*)::INTEGER AS count
       FROM assessments
       GROUP BY risk_level`,
      ),
      pool.query(
        `SELECT c.id, c.name,
              COALESCE(
                ROUND(
                  (SUM(aa.normalized_score * q.weight) /
                   NULLIF(SUM(5 * q.weight), 0) * 100)::NUMERIC,
                  1
                ),
                0
              ) AS average_score
       FROM assessment_categories c
       LEFT JOIN assessment_questions q ON q.category_id = c.id
       LEFT JOIN assessment_answers aa ON aa.question_id = q.id
       GROUP BY c.id, c.name
       ORDER BY c.id`,
      ),
      pool.query(
        `SELECT id, actor_name, action, category, target_id, target_name, created_at
       FROM admin_audit_logs
       ORDER BY created_at DESC
       LIMIT 5`,
      ),
    ]);
  return {
    totalUsers: users.rows[0].total,
    verifiedUsers: users.rows[0].verified,
    totalAssessments: assessmentStats.rows[0].total,
    averageScore: Number(assessmentStats.rows[0].average_score),
    highRiskAssessments: assessmentStats.rows[0].high_risk,
    riskDistribution: riskLevels.rows,
    categoryPerformance: categories.rows,
    recentActivity: recentActivity.rows,
  };
}

export async function getUsers() {
  const result = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.email_verified, u.created_at,
            COUNT(a.id)::INTEGER AS assessment_count,
            MAX(a.completed_at) AS latest_assessment_at
     FROM users u
     LEFT JOIN assessments a ON a.user_id = u.id
     WHERE u.role = 'user'
     GROUP BY u.id
     ORDER BY u.created_at DESC`,
  );
  return result.rows;
}

export async function getUserAssessments(userId) {
  const user = await pool.query(
    "SELECT id FROM users WHERE id = $1 AND role = $2",
    [userId, "user"],
  );
  if (!user.rowCount) throw new ApiError(404, "User not found.");
  const result = await pool.query(
    `SELECT id, total_score, risk_level, completed_at
     FROM assessments
     WHERE user_id = $1
     ORDER BY completed_at DESC`,
    [userId],
  );
  return result.rows;
}

export async function getQuestions() {
  const [questions, categories] = await Promise.all([
    pool.query(
      `SELECT q.id, q.category_id, c.name AS category_name, q.question_code,
              q.question_text, q.question_type, q.weight, q.is_reverse,
              q.is_active, q.archived_at, q.version, q.updated_at,
              (SELECT COUNT(*)::INTEGER FROM assessment_answers aa WHERE aa.question_id = q.id) AS answer_count,
              (SELECT COUNT(DISTINCT aa.assessment_id)::INTEGER FROM assessment_answers aa WHERE aa.question_id = q.id) AS assessment_count
       FROM assessment_questions q
       JOIN assessment_categories c ON c.id = q.category_id
       ORDER BY q.id`,
    ),
    pool.query("SELECT id, name FROM assessment_categories ORDER BY id"),
  ]);
  return { questions: questions.rows, categories: categories.rows };
}

export async function createQuestion(adminId, input) {
  return withTransaction(async (client) => {
    const category = await client.query(
      "SELECT id FROM assessment_categories WHERE id = $1",
      [input.categoryId],
    );
    if (!category.rowCount)
      throw new ApiError(400, "Question category not found.");
    const sequence = await client.query(
      `SELECT nextval(pg_get_serial_sequence('assessment_questions', 'id'))::INTEGER AS id`,
    );
    const id = sequence.rows[0].id;
    const questionCode =
      input.questionCode?.trim() || `Q${String(id).padStart(2, "0")}`;
    if (!/^[A-Za-z0-9_-]+$/.test(questionCode))
      throw new ApiError(
        400,
        "Question code may contain only letters, numbers, underscores, and hyphens.",
      );
    const duplicate = await client.query(
      "SELECT id FROM assessment_questions WHERE question_code = $1",
      [questionCode],
    );
    if (duplicate.rowCount)
      throw new ApiError(409, "Question code already exists.");
    const result = await client.query(
      `INSERT INTO assessment_questions
         (id, category_id, question_code, question_text, question_type, weight, is_reverse, is_active, version)
       VALUES ($1, $2, $3, $4, 'likert', $5, $6, TRUE, 1)
       RETURNING id, question_code, question_text, category_id, weight, is_reverse, is_active, version, updated_at`,
      [
        id,
        input.categoryId,
        questionCode,
        input.questionText,
        input.weight,
        input.isReverse,
      ],
    );
    await logAdminAction(client, adminId, {
      action: "QUESTION_CREATED",
      category: "Question Management",
      targetId: result.rows[0].question_code,
      targetName: result.rows[0].question_text,
      metadata: { after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function updateQuestion(adminId, questionId, input) {
  return withTransaction(async (client) => {
    const category = await client.query(
      "SELECT name FROM assessment_categories WHERE id = $1",
      [input.categoryId],
    );
    if (!category.rowCount)
      throw new ApiError(400, "Question category not found.");
    const before = await client.query(
      "SELECT * FROM assessment_questions WHERE id = $1",
      [questionId],
    );
    if (!before.rowCount) throw new ApiError(404, "Question not found.");
    if (
      input.questionCode &&
      input.questionCode !== before.rows[0].question_code
    ) {
      const duplicate = await client.query(
        "SELECT id FROM assessment_questions WHERE question_code = $1 AND id <> $2",
        [input.questionCode, questionId],
      );
      if (duplicate.rowCount)
        throw new ApiError(409, "Question code already exists.");
    }
    const result = await client.query(
      `UPDATE assessment_questions
       SET question_text = $1, category_id = $2, is_reverse = $3,
           weight = $4, question_code = COALESCE($5, question_code),
           version = version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING id, question_code, question_text, category_id, weight, is_reverse, is_active, version, updated_at`,
      [
        input.questionText,
        input.categoryId,
        input.isReverse,
        input.weight,
        input.questionCode || null,
        questionId,
      ],
    );
    if (!result.rowCount) throw new ApiError(404, "Question not found.");
    await logAdminAction(client, adminId, {
      action: "QUESTION_UPDATED",
      category: "Question Management",
      targetId: result.rows[0].question_code,
      targetName: result.rows[0].question_text,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return { ...result.rows[0], category_name: category.rows[0].name };
  });
}

// export async function deleteQuestion(adminId, questionId) {
//   return withTransaction(async (client) => {
//     const question = await client.query(
//       "SELECT id, question_code, question_text FROM assessment_questions WHERE id = $1",
//       [questionId],
//     );
//     if (!question.rowCount) throw new ApiError(404, "Question not found.");
//     // const references = await client.query(
//     //   `SELECT
//     //      EXISTS (SELECT 1 FROM assessment_answers WHERE question_id = $1) AS has_answers,
//     //      EXISTS (SELECT 1 FROM recommendations WHERE question_id = $1) AS has_recommendations`,
//     //   [questionId]
//     // )
//     const references = await client.query(
//       `SELECT
//      EXISTS (SELECT 1 FROM assessment_answers WHERE question_id = $1) AS has_answers,
//      EXISTS (SELECT 1 FROM recommendations WHERE question_id = $1) AS has_recommendations,
//      EXISTS (SELECT 1
//              FROM assessment_attempts a,
//                   jsonb_array_elements(a.scoring_snapshot->'questions') e
//              WHERE a.completed_at IS NULL
//                AND a.expires_at > CURRENT_TIMESTAMP
//                AND (e->>'id')::INTEGER = $1) AS in_active_attempt`,
//       [questionId],
//     );
//     const ref = references.rows[0];
//     if (ref.has_answers || ref.has_recommendations) {
//       throw new ApiError(
//         409,
//         "This question is used by assessments or recommendations and cannot be deleted.",
//       );
//     }
//     if (ref.in_active_attempt) {
//       throw new ApiError(
//         409,
//         "A user is currently taking an assessment that includes this question. Archive it instead, or try again after the attempt expires (2 hours).",
//       );
//     }
//     if (
//       references.rows[0].has_answers ||
//       references.rows[0].has_recommendations
//     ) {
//       throw new ApiError(
//         409,
//         "This question is used by assessments or recommendations and cannot be deleted.",
//       );
//     }
//     await client.query("DELETE FROM assessment_questions WHERE id = $1", [
//       questionId,
//     ]);
//     await logAdminAction(client, adminId, {
//       action: "Question Deleted",
//       category: "Question Management",
//       targetId: question.rows[0].question_code,
//       targetName: question.rows[0].question_text,
//     });
//     return { id: questionId };
//   });
// }

export async function deleteQuestion(adminId, questionId) {
  return withTransaction(async (client) => {
    const question = await client.query(
      'SELECT id, question_code, question_text FROM assessment_questions WHERE id = $1',
      [questionId]
    )
    if (!question.rowCount) throw new ApiError(404, 'Question not found.')

    const references = await client.query(
      `SELECT
         EXISTS (SELECT 1 FROM assessment_answers WHERE question_id = $1) AS has_answers,
         EXISTS (SELECT 1 FROM recommendations WHERE question_id = $1) AS has_recommendations,
         EXISTS (SELECT 1
                 FROM assessment_attempts a,
                      jsonb_array_elements(a.scoring_snapshot->'questions') e
                 WHERE a.completed_at IS NULL
                   AND a.expires_at > CURRENT_TIMESTAMP
                   AND (e->>'id')::INTEGER = $1) AS in_active_attempt`,
      [questionId]
    )
    const ref = references.rows[0]
    if (ref.has_answers || ref.has_recommendations) {
      throw new ApiError(409, 'This question is used by assessments or recommendations and cannot be deleted.')
    }
    if (ref.in_active_attempt) {
      throw new ApiError(409, 'A user is currently taking an assessment that includes this question. Archive it instead, or try again after the attempt expires (2 hours).')
    }

    await client.query('DELETE FROM assessment_questions WHERE id = $1', [questionId])
    await logAdminAction(client, adminId, {
      action: 'Question Deleted',
      category: 'Question Management',
      targetId: question.rows[0].question_code,
      targetName: question.rows[0].question_text
    })
    return { id: questionId }
  })
}

export async function archiveQuestion(adminId, questionId) {
  return withTransaction(async (client) => {
    const activeCount = await client.query(
      "SELECT COUNT(*)::INTEGER AS count FROM assessment_questions WHERE is_active = TRUE",
    );
    const target = await client.query(
      "SELECT is_active FROM assessment_questions WHERE id = $1",
      [questionId],
    );
    if (
      target.rowCount &&
      target.rows[0].is_active &&
      activeCount.rows[0].count <= 1
    ) {
      throw new ApiError(
        409,
        "At least one assessment question must remain active.",
      );
    }
    const before = await client.query(
      `SELECT id, question_code, question_text, is_active
       FROM assessment_questions WHERE id = $1`,
      [questionId],
    );
    if (!before.rowCount) throw new ApiError(404, "Question not found.");
    const result = await client.query(
      `UPDATE assessment_questions
       SET is_active = FALSE, archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, question_code, question_text, is_active, archived_at, updated_at`,
      [questionId],
    );
    await logAdminAction(client, adminId, {
      action: "QUESTION_ARCHIVED",
      category: "Question Management",
      targetId: result.rows[0].question_code,
      targetName: result.rows[0].question_text,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function restoreQuestion(adminId, questionId) {
  return withTransaction(async (client) => {
    const before = await client.query(
      `SELECT id, question_code, question_text, is_active, archived_at
       FROM assessment_questions WHERE id = $1`,
      [questionId],
    );
    if (!before.rowCount) throw new ApiError(404, "Question not found.");
    const result = await client.query(
      `UPDATE assessment_questions
       SET is_active = TRUE, archived_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, question_code, question_text, is_active, archived_at, updated_at`,
      [questionId],
    );
    await logAdminAction(client, adminId, {
      action: "QUESTION_RESTORED",
      category: "Question Management",
      targetId: result.rows[0].question_code,
      targetName: result.rows[0].question_text,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function getRecommendations() {
  const result = await pool.query(
    `SELECT r.id, r.question_id, r.recommendation_text, r.priority,
            r.is_active, r.archived_at, r.version, r.updated_at,
            q.question_code, q.question_text, c.name AS category_name
     FROM recommendations r
     JOIN assessment_questions q ON q.id = r.question_id
     JOIN assessment_categories c ON c.id = q.category_id
     ORDER BY r.priority, r.id`,
  );
  return result.rows;
}

export async function createRecommendation(adminId, input) {
  return withTransaction(async (client) => {
    const question = await client.query(
      "SELECT question_code FROM assessment_questions WHERE id = $1",
      [input.questionId],
    );
    if (!question.rowCount) throw new ApiError(400, "Question not found.");
    const result = await client.query(
      `INSERT INTO recommendations (question_id, recommendation_text, priority)
       VALUES ($1, $2, $3)
       RETURNING id, question_id, recommendation_text, priority, updated_at`,
      [input.questionId, input.recommendationText, input.priority],
    );
    await logAdminAction(client, adminId, {
      action: "RECOMMENDATION_CREATED",
      category: "Recommendation Management",
      targetId: `R${result.rows[0].id}`,
      targetName: question.rows[0].question_code,
      metadata: { after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function updateRecommendation(adminId, recommendationId, input) {
  return withTransaction(async (client) => {
    const question = await client.query(
      "SELECT question_code FROM assessment_questions WHERE id = $1",
      [input.questionId],
    );
    if (!question.rowCount) throw new ApiError(400, "Question not found.");
    const before = await client.query(
      "SELECT * FROM recommendations WHERE id = $1",
      [recommendationId],
    );
    if (!before.rowCount) throw new ApiError(404, "Recommendation not found.");
    const result = await client.query(
      `UPDATE recommendations
       SET question_id = $1, recommendation_text = $2, priority = $3,
           version = version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING id, question_id, recommendation_text, priority, updated_at`,
      [
        input.questionId,
        input.recommendationText,
        input.priority,
        recommendationId,
      ],
    );
    if (!result.rowCount) throw new ApiError(404, "Recommendation not found.");
    await logAdminAction(client, adminId, {
      action: "RECOMMENDATION_UPDATED",
      category: "Recommendation Management",
      targetId: `R${result.rows[0].id}`,
      targetName: question.rows[0].question_code,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function deleteRecommendation(adminId, recommendationId) {
  return withTransaction(async (client) => {
    const recommendation = await client.query(
      `SELECT r.id, q.question_code
       FROM recommendations r
       JOIN assessment_questions q ON q.id = r.question_id
       WHERE r.id = $1`,
      [recommendationId],
    );
    if (!recommendation.rowCount)
      throw new ApiError(404, "Recommendation not found.");
    await client.query("DELETE FROM recommendations WHERE id = $1", [
      recommendationId,
    ]);
    await logAdminAction(client, adminId, {
      action: "Recommendation Deleted",
      category: "Recommendation Management",
      targetId: `R${recommendationId}`,
      targetName: recommendation.rows[0].question_code,
    });
    return { id: recommendationId };
  });
}

export async function archiveRecommendation(adminId, recommendationId) {
  return withTransaction(async (client) => {
    const before = await client.query(
      `SELECT r.*, q.question_code
       FROM recommendations r JOIN assessment_questions q ON q.id = r.question_id
       WHERE r.id = $1`,
      [recommendationId],
    );
    if (!before.rowCount) throw new ApiError(404, "Recommendation not found.");
    const result = await client.query(
      `UPDATE recommendations
       SET is_active = FALSE, archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, question_id, recommendation_text, priority, is_active, archived_at, version, updated_at`,
      [recommendationId],
    );
    await logAdminAction(client, adminId, {
      action: "RECOMMENDATION_ARCHIVED",
      category: "Recommendation Management",
      targetId: `R${recommendationId}`,
      targetName: before.rows[0].question_code,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function restoreRecommendation(adminId, recommendationId) {
  return withTransaction(async (client) => {
    const before = await client.query(
      `SELECT r.*, q.question_code
       FROM recommendations r JOIN assessment_questions q ON q.id = r.question_id
       WHERE r.id = $1`,
      [recommendationId],
    );
    if (!before.rowCount) throw new ApiError(404, "Recommendation not found.");
    const result = await client.query(
      `UPDATE recommendations
       SET is_active = TRUE, archived_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, question_id, recommendation_text, priority, is_active, archived_at, version, updated_at`,
      [recommendationId],
    );
    await logAdminAction(client, adminId, {
      action: "RECOMMENDATION_RESTORED",
      category: "Recommendation Management",
      targetId: `R${recommendationId}`,
      targetName: before.rows[0].question_code,
      metadata: { before: before.rows[0], after: result.rows[0] },
    });
    return result.rows[0];
  });
}

export async function getAuditLogs() {
  const result = await pool.query(
    `SELECT id, actor_name, actor_email, action, category, target_id, target_name,
            metadata, created_at
     FROM admin_audit_logs
     ORDER BY created_at DESC
     LIMIT 500`,
  );
  return result.rows;
}

async function logAdminAction(
  client,
  adminId,
  { action, category, targetId, targetName, metadata = {} },
) {
  const result = await client.query(
    `INSERT INTO admin_audit_logs
       (actor_id, actor_name, actor_email, action, category, target_id, target_name, metadata)
     SELECT id, name, email, $2, $3, $4, $5, $6::jsonb
     FROM users
     WHERE id = $1 AND role = 'admin'`,
    [
      adminId,
      action,
      category,
      String(targetId),
      targetName,
      JSON.stringify(metadata),
    ],
  );
  if (!result.rowCount)
    throw new ApiError(403, "Administrator access is no longer available.");
}

async function withTransaction(operation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error(
        "Admin transaction rollback failed:",
        rollbackError.message,
      );
    }
    throw error;
  } finally {
    client.release();
  }
}
