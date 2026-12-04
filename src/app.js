import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import apiRoutes from './routes/index.js'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import authRoutes from './routes/auth.routes.js'
import profileRoutes from './routes/profile.routes.js'
import assessmentRoutes from './routes/assessment.routes.js'
import urlCheckRoutes from './routes/urlCheck.routes.js'
import adminRoutes from './routes/admin.routes.js'
import { errorMiddleware } from './middlewares/errorMiddleware.js'
import { notFoundMiddleware } from './middlewares/notFoundMiddleware.js'


const app = express()

app.use(cors({
  origin: process.env.FRONTEND_URL?.split(',').map((value) => value.trim()) || ['http://localhost:5173'],
  credentials: true
}))
app.use(helmet())
app.use(express.json({ limit: '100kb' }))
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}))

app.get('/', (req, res) => {
  res.json({ message: 'Project RPL API is running.' })
})

app.use('/api', apiRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/users', profileRoutes)
app.use('/api/assessments', assessmentRoutes)
app.use('/api/url-checks', urlCheckRoutes)
app.use('/api/admin', adminRoutes)
app.use(notFoundMiddleware)
app.use(errorMiddleware)

export default app
