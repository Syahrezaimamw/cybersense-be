import { z } from 'zod'

export const createAssessmentSchema = z.object({
  attemptId: z.string().uuid(),
  answers: z.array(z.object({
    questionId: z.number().int().positive(),
    rawScore: z.number().int().min(1).max(5)
  })).min(1).max(100)
})
