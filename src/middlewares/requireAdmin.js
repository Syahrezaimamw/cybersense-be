import { pool } from '../config/database.js'
import { ApiError } from '../utils/ApiError.js'

export async function requireAdmin(req, res, next) {
  try {
    const result = await pool.query(
      'SELECT role FROM users WHERE id = $1',
      [req.user.id]
    )
    if (!result.rowCount || result.rows[0].role !== 'admin') {
      return next(new ApiError(403, 'Administrator access required.'))
    }
    return next()
  } catch (error) {
    return next(error)
  }
}
