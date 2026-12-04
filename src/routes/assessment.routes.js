import { Router } from 'express'
import { authenticate } from '../middlewares/authMiddleware.js'
import { validate } from '../middlewares/validationMiddleware.js'
import { createAssessmentSchema } from '../validators/assessmentValidators.js'
import { getQuestions, createAssessment, getHistory, getDetail, getPdf } from '../controllers/assessment.controller.js'

const router = Router()
router.use(authenticate)
router.get('/questions', getQuestions)
router.post('/', validate(createAssessmentSchema), createAssessment)
router.get('/', getHistory)
router.get('/:id/pdf', getPdf)
router.get('/:id', getDetail)

export default router
