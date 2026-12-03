import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { authenticate } from '../middlewares/authMiddleware.js'
import { validate } from '../middlewares/validationMiddleware.js'
import { createUrlCheckSchema } from '../validators/urlValidators.js'
import { createCheck, getHistory, getDetail } from '../controllers/urlCheck.controller.js'

const router = Router()
const urlCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many URL checks. Please try again later.'
  }
})

router.use(authenticate)
router.post('/', urlCheckLimiter, validate(createUrlCheckSchema), createCheck)
router.get('/', getHistory)
router.get('/:id', getDetail)

export default router
