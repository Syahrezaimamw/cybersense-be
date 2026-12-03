import { ApiError } from '../utils/ApiError.js'

export async function sendVerificationEmail({ email, name, otp }) {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    throw new ApiError(
      503,
      'Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM to enable OTP email.'
    )
  }

  let response
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'Your CyberSense verification code',
        text: `Hello ${name},\n\nYour CyberSense verification code is ${otp}. It expires in 5 minutes.\n\nIf you did not request this, you can ignore this email.`
      }),
      signal: AbortSignal.timeout(10000)
    })
  } catch (error) {
    console.error('Resend email delivery failed:', error.message)
    throw new ApiError(502, 'Unable to send the verification email. Please try again.')
  }

  if (!response.ok) {
    const details = await response.text()
    console.error(`Resend email delivery failed with status ${response.status}:`, details)
    throw new ApiError(502, 'Unable to send the verification email. Please try again.')
  }
}
