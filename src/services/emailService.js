import { ApiError } from '../utils/ApiError.js'

async function sendEmail({ email, subject, text, attachments = [], purpose }) {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.EMAIL_FROM?.trim()
  if (!apiKey || !from) {
    throw new ApiError(
      503,
      'Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM to enable email reports.'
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
        subject,
        text,
        ...(attachments.length ? { attachments } : {})
      }),
      signal: AbortSignal.timeout(10000)
    })
  } catch (error) {
    console.error(`Resend ${purpose} email delivery failed:`, error.message)
    throw new ApiError(502, `Unable to send the ${purpose} email. Please try again.`)
  }

  if (!response.ok) {
    const details = await response.text()
    console.error(`Resend ${purpose} email delivery failed with status ${response.status}:`, details)
    throw new ApiError(502, `Unable to send the ${purpose} email. Please try again.`)
  }
}

export async function sendVerificationEmail({ email, name, otp }) {
  await sendEmail({
    email,
    subject: 'Your CyberSense verification code',
    text: `Hello ${name},\n\nYour CyberSense verification code is ${otp}. It expires in 5 minutes.\n\nIf you did not request this, you can ignore this email.`,
    purpose: 'verification'
  })
}

export async function sendAssessmentReportEmail({ email, name, assessment, pdf }) {
  const score = Number(assessment.total_score).toFixed(1)
  await sendEmail({
    email,
    subject: `CyberSense Assessment Report — ${assessment.risk_level} Risk`,
    text: [
      `Hello ${name},`,
      '',
      'Your CyberSense assessment is complete.',
      `Assessment ID: ${assessment.id}`,
      `Overall score: ${score}%`,
      `Risk level: ${assessment.risk_level}`,
      '',
      'Your detailed assessment results and recommendations are attached as a PDF.'
    ].join('\n'),
    attachments: [{
      filename: `assessment-${assessment.id}.pdf`,
      content: pdf.toString('base64')
    }],
    purpose: 'assessment report'
  })
}
