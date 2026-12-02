import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { register, login, refresh } from '../controllers/auth.controller.js'
import { validate } from '../middlewares/validationMiddleware.js'
import { registerSchema, loginSchema } from '../validators/authValidators.js'
import { z } from 'zod'

const router = Router()
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false
})
const refreshSchema = z.object({ refreshToken: z.string().min(1) })

router.post('/register', authLimiter, validate(registerSchema), register)
router.post('/login', authLimiter, validate(loginSchema), login)
router.post('/refresh', authLimiter, validate(refreshSchema), refresh)

export default router
