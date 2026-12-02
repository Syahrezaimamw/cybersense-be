import * as assessmentService from '../services/assessmentService.js'
import { successResponse } from '../utils/ApiResponse.js'

export async function getQuestions(req, res, next) {
  try {
    const data = await assessmentService.getQuestions()
    return successResponse(res, 200, 'Assessment questions retrieved.', data)
  } catch (error) { return next(error) }
}

export async function createAssessment(req, res, next) {
  try {
    const data = await assessmentService.createAssessment(req.user.id, req.body.answers)
    return successResponse(res, 201, 'Assessment completed.', data)
  } catch (error) { return next(error) }
}

export async function getHistory(req, res, next) {
  try {
    const data = await assessmentService.getAssessmentHistory(req.user.id)
    return successResponse(res, 200, 'Assessment history retrieved.', data)
  } catch (error) { return next(error) }
}

export async function getDetail(req, res, next) {
  try {
    const data = await assessmentService.getAssessmentDetail(req.user.id, req.params.id)
    return successResponse(res, 200, 'Assessment retrieved.', data)
  } catch (error) { return next(error) }
}
