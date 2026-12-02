import * as profileService from '../services/profileService.js'
import { successResponse } from '../utils/ApiResponse.js'

export async function getMe(req, res, next) {
  try {
    const data = await profileService.getProfile(req.user.id)
    return successResponse(res, 200, 'Profile retrieved.', data)
  } catch (error) {
    return next(error)
  }
}

export async function updateMe(req, res, next) {
  try {
    const data = await profileService.updateProfile(req.user.id, req.body.name)
    return successResponse(res, 200, 'Profile updated.', data)
  } catch (error) {
    return next(error)
  }
}

export async function changePassword(req, res, next) {
  try {
    await profileService.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword)
    return successResponse(res, 200, 'Password updated.')
  } catch (error) {
    return next(error)
  }
}
