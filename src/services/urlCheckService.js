import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'
import { normalizeUrl } from '../utils/normalizeUrl.js'
import { checkPhishTank } from './providers/phishTankService.js'

export async function createUrlCheck(userId, inputUrl) {
  const { original, normalizedUrl } = normalizeUrl(inputUrl)
  const providerResult = await pool.query(
    `SELECT id, name, provider
     FROM security_apis
     WHERE name = $1 AND is_active = TRUE`,
    ['PhishTank']
  )
  if (!providerResult.rowCount) {
    throw new ApiError(503, 'PhishTank is not configured. Apply the URL-check database migration.')
  }
  const provider = providerResult.rows[0]

  const client = await pool.connect()
  let transactionStarted = false
  try {
    await client.query('BEGIN')
    transactionStarted = true

    const checkResult = await client.query(
      `INSERT INTO url_checks (user_id, url, normalized_url, status)
       VALUES ($1, $2, $3, 'PENDING')
       RETURNING id, user_id, url, normalized_url, status, risk_level,
                 risk_score, checked_at, created_at`,
      [userId, original, normalizedUrl]
    )
    const check = checkResult.rows[0]
    const startedAt = Date.now()
    let result
    let errorMessage = null

    try {
      result = await checkPhishTank(normalizedUrl)
    } catch (error) {
      errorMessage = error instanceof ApiError
        ? error.message
        : 'PhishTank check failed due to an unexpected error.'
    }

    const responseTimeMs = Date.now() - startedAt
    if (!result) {
      result = {
        provider: provider.provider,
        in_database: null,
        detected: null,
        verified: null,
        valid: null,
        phish_id: null,
        detail_url: null,
        provider_status: 'FAILED',
        threat_type: null,
        raw_response: {}
      }
    }

    const resultInsert = await client.query(
      `INSERT INTO url_check_results
         (url_check_id, api_id, in_database, detected, verified, valid,
          phish_id, detail_url, raw_response, provider_status, threat_type,
          error_message, response_time_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13)
       RETURNING id, in_database, detected, verified, valid, phish_id,
                 detail_url, checked_at, provider_status, threat_type,
                 error_message, response_time_ms`,
      [
        check.id,
        provider.id,
        result.in_database,
        result.detected,
        result.verified,
        result.valid,
        result.phish_id,
        result.detail_url,
        JSON.stringify(result.raw_response),
        result.provider_status,
        result.threat_type,
        errorMessage,
        responseTimeMs
      ]
    )

    const status = errorMessage ? 'FAILED' : 'COMPLETED'
    const riskLevel = errorMessage ? 'FAILED' : result.provider_status
    const updatedCheck = await client.query(
      `UPDATE url_checks
       SET status = $1, risk_level = $2, risk_score = NULL,
           checked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING id, user_id, url, normalized_url, status, risk_level,
                 risk_score, checked_at, created_at`,
      [status, riskLevel, check.id]
    )

    await client.query('COMMIT')
    transactionStarted = false
    return {
      ...updatedCheck.rows[0],
      results: [{
        ...resultInsert.rows[0],
        api_name: provider.name,
        provider: provider.provider
      }]
    }
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('URL check transaction rollback failed:', rollbackError.message)
      }
    }
    throw error
  } finally {
    client.release()
  }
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
            r.phish_id, r.detail_url, r.checked_at, r.provider_status,
            r.threat_type, r.error_message, r.response_time_ms,
            a.name AS api_name, a.provider
     FROM url_check_results r
     JOIN security_apis a ON a.id = r.api_id
     WHERE r.url_check_id = $1
     ORDER BY r.checked_at DESC`,
    [id]
  )
  return { ...check.rows[0], results: results.rows }
}
