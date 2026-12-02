import * as authService from '../services/authService.js'
import { successResponse } from '../utils/ApiResponse.js'

export async function register(req, res, next) {
  try {
    const result = await authService.register(req.body)
    return successResponse(res, 201, 'Registration successful.', result)
  } catch (error) {
    return next(error)
  }
}

export async function login(req, res, next) {
  try {
    const result = await authService.login(req.body)
    return successResponse(res, 200, 'Login successful.', result)
  } catch (error) {
    return next(error)
  }
}

export async function refresh(req, res, next) {
  try {
    const result = await authService.refresh(req.body.refreshToken)
    return successResponse(res, 200, 'Token refreshed.', result)
  } catch (error) {
    return next(error)
  }
}
