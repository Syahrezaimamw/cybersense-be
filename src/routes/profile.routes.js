import { Router } from 'express'
import { authenticate } from '../middlewares/authMiddleware.js'
import { validate } from '../middlewares/validationMiddleware.js'
import { getMe, updateMe, changePassword } from '../controllers/profile.controller.js'
import { updateProfileSchema, changePasswordSchema } from '../validators/profileValidators.js'

const router = Router()
router.use(authenticate)
router.get('/me', getMe)
router.patch('/me', validate(updateProfileSchema), updateMe)
router.patch('/me/password', validate(changePasswordSchema), changePassword)

export default router
