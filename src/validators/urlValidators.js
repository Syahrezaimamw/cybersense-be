import { z } from 'zod'

export const createUrlCheckSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  normalizedUrl: z.string().trim().min(1).max(2048).optional()
})
