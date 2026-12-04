import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { randomInt, randomUUID } from 'node:crypto'
import { pool } from '../config/database.js'
import { sendVerificationEmail } from './emailService.js'
import { ApiError } from '../utils/ApiError.js'

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role || 'user',
    created_at: row.created_at
  }
}

function signAccessToken(user) {
  return jwt.sign({ type: 'access' }, process.env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m'
  })
}

function signRefreshToken(user) {
  return jwt.sign({ type: 'refresh' }, process.env.JWT_REFRESH_SECRET, {
    subject: user.id,
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d'
  })
}

export async function register({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail.endsWith('@gmail.com')) {
    throw new ApiError(400, 'Only Gmail addresses are allowed.')
  }
  const passwordHash = await bcrypt.hash(password, 12)
  const otp = String(randomInt(100000, 1000000))
  const otpHash = await bcrypt.hash(otp, 10)

  return withTransaction(async (client) => {
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail])
    if (existing.rowCount) throw new ApiError(409, 'An account with this email already exists.')

    const result = await client.query(
      `INSERT INTO users (name, email, password_hash, email_verified)
       VALUES ($1, $2, $3, FALSE)
       RETURNING id, name, email, created_at`,
      [name.trim(), normalizedEmail, passwordHash]
    )
    const user = result.rows[0]

    await client.query(
      `INSERT INTO email_verifications
         (id, user_id, otp_hash, expires_at, last_sent_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP + INTERVAL '5 minutes', CURRENT_TIMESTAMP)`,
      [randomUUID(), user.id, otpHash]
    )
    await sendVerificationEmail({ email: normalizedEmail, name: user.name, otp })
    return { user: publicUser(user) }
  })
}

export async function login({ email, password }) {
  const result = await pool.query(
    'SELECT id, name, email, password_hash, created_at, email_verified, role FROM users WHERE email = $1',
    [email.trim().toLowerCase()]
  )
  if (!result.rowCount) throw new ApiError(401, 'Invalid email or password.')

  const user = result.rows[0]
  const valid = await bcrypt.compare(password, user.password_hash)
  if (!valid) throw new ApiError(401, 'Invalid email or password.')
  if (!user.email_verified) throw new ApiError(403, 'Please verify your email before logging in.')

  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user)
  }
}

export async function verifyEmail({ email, otp }) {
  const normalizedEmail = email.trim().toLowerCase()
  const result = await withTransaction(async (client) => {
    const userResult = await client.query(
      `SELECT id, name, email, email_verified
       FROM users WHERE email = $1 FOR UPDATE`,
      [normalizedEmail]
    )
    if (!userResult.rowCount) throw new ApiError(404, 'Account not found.')
    const user = userResult.rows[0]
    if (user.email_verified) throw new ApiError(409, 'This email is already verified.')

    const verificationResult = await client.query(
      `SELECT id, otp_hash, expires_at, attempts, verified_at
       FROM email_verifications WHERE user_id = $1 FOR UPDATE`,
      [user.id]
    )
    if (!verificationResult.rowCount) {
      throw new ApiError(400, 'No active verification code. Request a new code.')
    }

    const verification = verificationResult.rows[0]
    if (verification.verified_at) throw new ApiError(409, 'This verification code has already been used.')
    if (new Date(verification.expires_at).getTime() <= Date.now()) {
      throw new ApiError(400, 'The verification code has expired. Request a new code.')
    }
    if (verification.attempts >= 5) {
      throw new ApiError(429, 'Too many incorrect attempts. Request a new code.')
    }

    const valid = await bcrypt.compare(otp, verification.otp_hash)
    if (!valid) {
      const attempts = verification.attempts + 1
      await client.query(
        `UPDATE email_verifications
         SET attempts = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [attempts, verification.id]
      )
      return { kind: 'invalid', attempts }
    }

    await client.query(
      `UPDATE users
       SET email_verified = TRUE,
           email_verified_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [user.id]
    )
    await client.query(
      `UPDATE email_verifications
       SET verified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [verification.id]
    )
    return { kind: 'verified', user: publicUser(user) }
  })

  if (result.kind === 'invalid') {
    throw new ApiError(
      result.attempts >= 5 ? 429 : 400,
      result.attempts >= 5
        ? 'Too many incorrect attempts. Request a new code.'
        : 'The verification code is incorrect.'
    )
  }
  return { user: result.user }
}

export async function resendOtp({ email }) {
  const normalizedEmail = email.trim().toLowerCase()
  return withTransaction(async (client) => {
    const userResult = await client.query(
      `SELECT id, name, email, email_verified
       FROM users WHERE email = $1 FOR UPDATE`,
      [normalizedEmail]
    )
    if (!userResult.rowCount) throw new ApiError(404, 'Account not found.')
    const user = userResult.rows[0]
    if (user.email_verified) throw new ApiError(409, 'This email is already verified.')

    const verificationResult = await client.query(
      `SELECT id, last_sent_at
       FROM email_verifications WHERE user_id = $1 FOR UPDATE`,
      [user.id]
    )
    const previous = verificationResult.rows[0]
    if (previous) {
      const availableAt = new Date(previous.last_sent_at).getTime() + 60_000
      const secondsRemaining = Math.ceil((availableAt - Date.now()) / 1000)
      if (secondsRemaining > 0) {
        throw new ApiError(429, `Please wait ${secondsRemaining} seconds before requesting another code.`)
      }
    }

    const otp = String(randomInt(100000, 1000000))
    const otpHash = await bcrypt.hash(otp, 10)
    await client.query(
      `INSERT INTO email_verifications
         (id, user_id, otp_hash, expires_at, attempts, last_sent_at, verified_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP + INTERVAL '5 minutes', 0, CURRENT_TIMESTAMP, NULL)
       ON CONFLICT (user_id) DO UPDATE
       SET otp_hash = EXCLUDED.otp_hash,
           expires_at = EXCLUDED.expires_at,
           attempts = 0,
           last_sent_at = EXCLUDED.last_sent_at,
           verified_at = NULL,
           updated_at = CURRENT_TIMESTAMP`,
      [randomUUID(), user.id, otpHash]
    )
    await sendVerificationEmail({ email: normalizedEmail, name: user.name, otp })
    return { email: normalizedEmail }
  })
}

export async function refresh(refreshToken) {
  let payload
  try {
    payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET)
  } catch {
    throw new ApiError(401, 'Invalid or expired refresh token.')
  }
  if (payload.type !== 'refresh') throw new ApiError(401, 'Invalid refresh token.')

  const result = await pool.query(
    'SELECT id, name, email, created_at, role FROM users WHERE id = $1',
    [payload.sub]
  )
  if (!result.rowCount) throw new ApiError(401, 'Invalid refresh token.')
  const user = result.rows[0]
  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user)
  }
}

async function withTransaction(operation) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    try {
      const result = await operation(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch (rollbackError) {
        console.error('Auth transaction rollback failed:', rollbackError.message)
      }
      throw error
    }
  } finally {
    client.release()
  }
}
