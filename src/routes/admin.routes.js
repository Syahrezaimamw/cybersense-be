import { Router } from 'express'
import { authenticate } from '../middlewares/authMiddleware.js'
import { requireAdmin } from '../middlewares/requireAdmin.js'
import { validate } from '../middlewares/validationMiddleware.js'
import {
  createQuestion,
  createRecommendation,
  deleteQuestion,
  deleteRecommendation,
  archiveRecommendation,
  restoreRecommendation,
  archiveQuestion,
  restoreQuestion,
  getAuditLogs,
  getOverview,
  getQuestions,
  getRecommendations,
  getUserAssessments,
  getUsers,
  updateQuestion,
  updateRecommendation
} from '../controllers/admin.controller.js'
import {
  idParamSchema,
  questionSchema,
  recommendationSchema,
  userIdParamSchema
} from '../validators/adminValidators.js'

const router = Router()
router.use(authenticate, requireAdmin)

router.get('/overview', getOverview)
router.get('/users', getUsers)
router.get('/users/:id/assessments', validate(userIdParamSchema, 'params'), getUserAssessments)
router.get('/questions', getQuestions)
router.post('/questions', validate(questionSchema), createQuestion)
router.patch('/questions/:id', validate(idParamSchema, 'params'), validate(questionSchema), updateQuestion)
router.post('/questions/:id/archive', validate(idParamSchema, 'params'), archiveQuestion)
router.post('/questions/:id/restore', validate(idParamSchema, 'params'), restoreQuestion)
router.delete('/questions/:id', validate(idParamSchema, 'params'), deleteQuestion)
router.get('/recommendations', getRecommendations)
router.post('/recommendations', validate(recommendationSchema), createRecommendation)
router.patch('/recommendations/:id', validate(idParamSchema, 'params'), validate(recommendationSchema), updateRecommendation)
router.post('/recommendations/:id/archive', validate(idParamSchema, 'params'), archiveRecommendation)
router.post('/recommendations/:id/restore', validate(idParamSchema, 'params'), restoreRecommendation)
router.delete('/recommendations/:id', validate(idParamSchema, 'params'), deleteRecommendation)
router.get('/audit-logs', getAuditLogs)

export default router
