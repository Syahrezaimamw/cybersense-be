import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createAssessmentPdf } from '../src/services/assessmentReportService.js'
import { sendAssessmentReportEmail } from '../src/services/emailService.js'

const originalFetch = globalThis.fetch
const originalApiKey = process.env.RESEND_API_KEY
const originalEmailFrom = process.env.EMAIL_FROM

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiKey === undefined) delete process.env.RESEND_API_KEY
  else process.env.RESEND_API_KEY = originalApiKey
  if (originalEmailFrom === undefined) delete process.env.EMAIL_FROM
  else process.env.EMAIL_FROM = originalEmailFrom
})

test('creates an assessment PDF and sends it as the report email attachment', async () => {
  process.env.RESEND_API_KEY = 'test-api-key'
  process.env.EMAIL_FROM = 'reports@example.test'

  const assessment = {
    id: 'assessment-123',
    total_score: 72.5,
    risk_level: 'Medium',
    completed_at: '2026-12-03T10:00:00.000Z',
    answers: [{
      category_id: 1,
      category_name: 'Password Security',
      question_code: 'PS-01',
      question_text: 'I use unique passwords for my accounts.',
      weight: 1,
      raw_score: 4,
      normalized_score: 4,
      recommendation_text: 'Use a password manager.'
    }]
  }
  const user = { name: 'Test User', email: 'user@example.test' }
  const pdf = await createAssessmentPdf({ assessment, user })
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')

  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, status: 200 }
  }

  await sendAssessmentReportEmail({
    email: user.email,
    name: user.name,
    assessment,
    pdf
  })

  assert.equal(request.url, 'https://api.resend.com/emails')
  const payload = JSON.parse(request.options.body)
  assert.equal(payload.to[0], user.email)
  assert.equal(payload.subject, 'CyberSense Assessment Report — Medium Risk')
  assert.match(payload.text, /Overall score: 72\.5%/)
  assert.equal(payload.attachments[0].filename, 'assessment-assessment-123.pdf')
  assert.deepEqual(Buffer.from(payload.attachments[0].content, 'base64'), pdf)
})
