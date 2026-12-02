import { Router } from 'express'
import { authenticate } from '../middlewares/authMiddleware.js'
import { validate } from '../middlewares/validationMiddleware.js'
import { createUrlCheckSchema } from '../validators/urlValidators.js'
import { createCheck, getHistory, getDetail } from '../controllers/urlCheck.controller.js'

const router = Router()
router.use(authenticate)
router.post('/', validate(createUrlCheckSchema), createCheck)
router.get('/', getHistory)
router.get('/:id', getDetail)

export default router
