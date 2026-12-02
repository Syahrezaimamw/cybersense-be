import jwt from 'jsonwebtoken'
import { ApiError } from '../utils/ApiError.js'

export function authenticate(req, res, next) {
  const [type, token] = (req.headers.authorization || '').split(' ')
  if (type !== 'Bearer' || !token) {
    return next(new ApiError(401, 'Authentication required.'))
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET)
    req.user = { id: payload.sub }
    return next()
  } catch {
    return next(new ApiError(401, 'Invalid or expired access token.'))
  }
}
