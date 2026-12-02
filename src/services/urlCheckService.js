import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'

export async function createUrlCheck(userId, url, normalizedUrl) {
  let normalized
  try {
    const parsed = new URL(normalizedUrl || (/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`))
    normalized = parsed.href
  } catch {
    throw new ApiError(400, 'Invalid URL.')
  }

  const result = await pool.query(
    `INSERT INTO url_checks (user_id, url, normalized_url, status)
     VALUES ($1, $2, $3, 'ERROR')
     RETURNING id, url, normalized_url, status, risk_level, risk_score, checked_at, created_at`,
    [userId, url, normalized]
  )
  return result.rows[0]
}

export async function getUrlHistory(userId) {
  const result = await pool.query(
    `SELECT id, url, normalized_url, status, risk_level, risk_score,
            checked_at, created_at
     FROM url_checks WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  )
  return result.rows
}

export async function getUrlDetail(userId, id) {
  const check = await pool.query(
    `SELECT id, url, normalized_url, status, risk_level, risk_score,
            checked_at, created_at
     FROM url_checks WHERE id = $1 AND user_id = $2`,
    [id, userId]
  )
  if (!check.rowCount) throw new ApiError(404, 'URL check not found.')

  const results = await pool.query(
    `SELECT r.id, r.in_database, r.detected, r.verified, r.valid,
            r.phish_id, r.detail_url, r.checked_at,
            a.name AS api_name, a.provider
     FROM url_check_results r
     JOIN security_apis a ON a.id = r.api_id
     WHERE r.url_check_id = $1
     ORDER BY r.checked_at DESC`,
    [id]
  )
  return { ...check.rows[0], results: results.rows }
}
