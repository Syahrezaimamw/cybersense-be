import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email, created_at: row.created_at }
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
  const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email])
  if (existing.rowCount) throw new ApiError(409, 'An account with this email already exists.')

  const passwordHash = await bcrypt.hash(password, 12)
  const result = await pool.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, created_at`,
    [name, email, passwordHash]
  )
  const user = result.rows[0]
  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user)
  }
}

export async function login({ email, password }) {
  const result = await pool.query(
    'SELECT id, name, email, password_hash, created_at FROM users WHERE email = $1',
    [email]
  )
  if (!result.rowCount) throw new ApiError(401, 'Invalid email or password.')

  const user = result.rows[0]
  const valid = await bcrypt.compare(password, user.password_hash)
  if (!valid) throw new ApiError(401, 'Invalid email or password.')

  return {
    user: publicUser(user),
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user)
  }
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
    'SELECT id, name, email, created_at FROM users WHERE id = $1',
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
