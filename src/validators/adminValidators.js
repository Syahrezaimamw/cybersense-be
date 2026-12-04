import { z } from 'zod'

export const questionSchema = z.object({
  questionText: z.string().trim().min(1).max(2000),
  categoryId: z.number().int().positive(),
  isReverse: z.boolean(),
  weight: z.number().positive().max(100).default(1),
  questionCode: z.string().trim().regex(/^[A-Za-z0-9_-]+$/, 'Question code may contain only letters, numbers, underscores, and hyphens.').max(100).optional()
})

export const recommendationSchema = z.object({
  questionId: z.number().int().positive(),
  recommendationText: z.string().trim().min(1).max(10000),
  priority: z.number().int().positive().default(1)
})

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive()
})

export const userIdParamSchema = z.object({
  id: z.string().uuid()
})
