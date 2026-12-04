import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'
import bcrypt from 'bcryptjs'

export async function getProfile(userId) {
  const result = await pool.query(
    'SELECT id, name, email, role, created_at, updated_at FROM users WHERE id = $1',
    [userId]
  )
  if (!result.rowCount) throw new ApiError(404, 'User not found.')
  return result.rows[0]
}

export async function updateProfile(userId, name) {
  const result = await pool.query(
    `UPDATE users SET name = $1, updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
     RETURNING id, name, email, role, created_at, updated_at`,
    [name, userId]
  )
  if (!result.rowCount) throw new ApiError(404, 'User not found.')
  return result.rows[0]
}

export async function changePassword(userId, currentPassword, newPassword) {
  const result = await pool.query(
    'SELECT password_hash FROM users WHERE id = $1',
    [userId]
  )
  if (!result.rowCount) throw new ApiError(404, 'User not found.')
  const valid = await bcrypt.compare(currentPassword, result.rows[0].password_hash)
  if (!valid) throw new ApiError(401, 'Current password is incorrect.')

  const passwordHash = await bcrypt.hash(newPassword, 12)
  await pool.query(
    'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
    [passwordHash, userId]
  )
}
