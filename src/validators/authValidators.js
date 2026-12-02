import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required.').max(100),
  email: z.string().trim().email('Invalid email format.').max(255).transform((value) => value.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters.').regex(/[A-Za-z]/, 'Password must contain a letter.').regex(/\d/, 'Password must contain a number.')
})

export const loginSchema = z.object({
  email: z.string().trim().email('Invalid email format.').max(255).transform((value) => value.toLowerCase()),
  password: z.string().min(1, 'Password is required.')
})
