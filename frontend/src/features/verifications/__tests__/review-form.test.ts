import { describe, expect, it } from 'vitest'

import { isReviewComplete, reviewResults } from '../components/evidence/review-form'
import type { EvidenceTarget } from '../types/evidence'

const target = (id: number): EvidenceTarget => ({
  id, control: id, requirement: null, label: `C${id}`, name: '', outcome: '', comment: '',
})
const targets = [target(1), target(2)]

describe('the review form', () => {
  it('needs a result for everything the evidence covers', () => {
    expect(isReviewComplete(targets, { 1: { outcome: 'pass' } })).toBe(false)
    expect(isReviewComplete(targets, { 1: { outcome: 'pass' }, 2: { outcome: 'pass' } })).toBe(true)
  })

  it('needs words for a failure', () => {
    const answers = { 1: { outcome: 'pass' as const }, 2: { outcome: 'fail' as const, comment: '  ' } }
    expect(isReviewComplete(targets, answers)).toBe(false)
    answers[2].comment = ' Rotation is off '
    expect(isReviewComplete(targets, answers)).toBe(true)
    expect(reviewResults(targets, answers)[1]).toEqual({ target: 2, outcome: 'fail', comment: 'Rotation is off' })
  })

  it('takes an exploratory test, which covers nothing', () => {
    expect(isReviewComplete([], {})).toBe(true)
  })
})
