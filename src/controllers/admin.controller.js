import * as adminService from '../services/adminService.js'
import { successResponse } from '../utils/ApiResponse.js'

function handle(operation, message, statusCode = 200) {
  return async (req, res, next) => {
    try {
      const data = await operation(req)
      return successResponse(res, statusCode, message, data)
    } catch (error) {
      return next(error)
    }
  }
}

export const getOverview = handle(() => adminService.getOverview(), 'Admin overview retrieved.')
export const getUsers = handle(() => adminService.getUsers(), 'Users retrieved.')
export const getUserAssessments = handle(
  (req) => adminService.getUserAssessments(req.params.id),
  'User assessments retrieved.'
)
export const getQuestions = handle(() => adminService.getQuestions(), 'Questions retrieved.')
export const createQuestion = handle(
  (req) => adminService.createQuestion(req.user.id, req.body),
  'Question created.',
  201
)
export const updateQuestion = handle(
  (req) => adminService.updateQuestion(req.user.id, Number(req.params.id), req.body),
  'Question updated.'
)
export const deleteQuestion = handle(
  (req) => adminService.deleteQuestion(req.user.id, Number(req.params.id)),
  'Question permanently deleted.'
)
export const archiveQuestion = handle(
  (req) => adminService.archiveQuestion(req.user.id, Number(req.params.id)),
  'Question archived.'
)
export const restoreQuestion = handle(
  (req) => adminService.restoreQuestion(req.user.id, Number(req.params.id)),
  'Question restored.'
)
export const getRecommendations = handle(
  () => adminService.getRecommendations(),
  'Recommendations retrieved.'
)
export const createRecommendation = handle(
  (req) => adminService.createRecommendation(req.user.id, req.body),
  'Recommendation created.',
  201
)
export const updateRecommendation = handle(
  (req) => adminService.updateRecommendation(req.user.id, Number(req.params.id), req.body),
  'Recommendation updated.'
)
export const deleteRecommendation = handle(
  (req) => adminService.deleteRecommendation(req.user.id, Number(req.params.id)),
  'Recommendation deleted.'
)
export const archiveRecommendation = handle(
  (req) => adminService.archiveRecommendation(req.user.id, Number(req.params.id)),
  'Recommendation archived.'
)
export const restoreRecommendation = handle(
  (req) => adminService.restoreRecommendation(req.user.id, Number(req.params.id)),
  'Recommendation restored.'
)
export const getAuditLogs = handle(() => adminService.getAuditLogs(), 'Audit log retrieved.')
