import * as urlCheckService from '../services/urlCheckService.js'
import { successResponse } from '../utils/ApiResponse.js'

export async function createCheck(req, res, next) {
  try {
    const data = await urlCheckService.createUrlCheck(req.user.id, req.body.url, req.body.normalizedUrl)
    return successResponse(res, 201, 'URL check created.', data)
  } catch (error) { return next(error) }
}

export async function getHistory(req, res, next) {
  try {
    const data = await urlCheckService.getUrlHistory(req.user.id)
    return successResponse(res, 200, 'URL check history retrieved.', data)
  } catch (error) { return next(error) }
}

export async function getDetail(req, res, next) {
  try {
    const data = await urlCheckService.getUrlDetail(req.user.id, req.params.id)
    return successResponse(res, 200, 'URL check retrieved.', data)
  } catch (error) { return next(error) }
}
