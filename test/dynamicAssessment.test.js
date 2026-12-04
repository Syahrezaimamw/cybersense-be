import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateDynamicScore } from '../src/services/assessmentService.js'

test('calculates weighted reverse and direct answers with the configured denominator', () => {
  const questions = [
    { id: 1, weight: 2, isReverse: false },
    { id: 2, weight: 1, isReverse: true }
  ]
  const answers = [
    { questionId: 1, rawScore: 5 },
    { questionId: 2, rawScore: 1 }
  ]

  const result = calculateDynamicScore(questions, answers)

  assert.equal(result.percentage, 100)
  assert.equal(result.riskLevel, 'Low')
})

test('rejects incomplete or extra configured answers', () => {
  const questions = [
    { id: 1, weight: 1, isReverse: false },
    { id: 2, weight: 1, isReverse: false }
  ]

  assert.throws(
    () => calculateDynamicScore(questions, [{ questionId: 1, rawScore: 5 }]),
    /denominator|answers/i
  )
})
