import * as assessmentService from '../services/assessmentService.js'
import { getProfile } from '../services/profileService.js'
import { createAssessmentPdf } from '../services/assessmentReportService.js'
import { sendAssessmentReportEmail } from '../services/emailService.js'
import { successResponse } from '../utils/ApiResponse.js'

export async function getQuestions(req, res, next) {
  try {
    const data = await assessmentService.getQuestions(req.user.id)
    return successResponse(res, 200, 'Assessment questions retrieved.', data)
  } catch (error) { return next(error) }
}

export async function createAssessment(req, res, next) {
  try {
    const data = await assessmentService.createAssessment(req.user.id, req.body.attemptId, req.body.answers)
    let emailSent = true
    try {
      const [assessment, user] = await Promise.all([
        assessmentService.getAssessmentDetail(req.user.id, data.id),
        getProfile(req.user.id)
      ])
      const pdf = await createAssessmentPdf({ assessment, user })
      await sendAssessmentReportEmail({
        email: user.email,
        name: user.name,
        assessment,
        pdf
      })
    } catch (error) {
      emailSent = false
      console.error('Assessment report email failed:', error.message)
    }
    return successResponse(res, 201, 'Assessment completed.', {
      ...data,
      emailSent,
      emailError: emailSent ? null : 'Assessment saved, but the report email could not be sent.'
    })
  } catch (error) { return next(error) }
}

export async function getHistory(req, res, next) {
  try {
    const data = await assessmentService.getAssessmentHistory(req.user.id)
    return successResponse(res, 200, 'Assessment history retrieved.', data)
  } catch (error) { return next(error) }
}

export async function getDetail(req, res, next) {
  try {
    const data = await assessmentService.getAssessmentDetail(req.user.id, req.params.id)
    return successResponse(res, 200, 'Assessment retrieved.', data)
  } catch (error) { return next(error) }
}

export async function getPdf(req, res, next) {
  try {
    const [assessment, user] = await Promise.all([
      assessmentService.getAssessmentDetail(req.user.id, req.params.id),
      getProfile(req.user.id)
    ])
    const pdf = await createAssessmentPdf({ assessment, user })
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="assessment-${assessment.id}.pdf"`,
      'Content-Length': pdf.length
    })
    return res.send(pdf)
  } catch (error) { return next(error) }
}
