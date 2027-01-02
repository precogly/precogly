import { describe, expect, it } from 'vitest'
import { nextEvidenceStep, showsVerification } from '../components/controls/evidence-step'
import { makeControl } from './control-fixtures'

const unchecked = { verification: 'not-checked', canSeeProof: true } as const

describe('the next step for the evidence of a control', () => {
  it('is adding some, for people who may', () => {
    expect(nextEvidenceStep(makeControl(unchecked), 'write')).toBe('add')
    expect(nextEvidenceStep(makeControl({ ...unchecked, verification: 'failing' }), 'write')).toBe('add')
    expect(nextEvidenceStep(makeControl({ ...unchecked, status: 'in-progress' }), 'write')).toBeNull()
    expect(nextEvidenceStep(makeControl(unchecked), 'read')).toBeNull()
    expect(nextEvidenceStep(makeControl(unchecked), undefined)).toBeNull()
  })

  it('is reviewing what waits, for an approver only', () => {
    const waiting = makeControl({ ...unchecked, awaitingReview: 1 })
    expect(nextEvidenceStep(waiting, 'approve')).toBe('review')
    expect(nextEvidenceStep(waiting, 'write')).toBe('awaiting')
  })

  it('is nothing once verified or stopped, or without access to the proof', () => {
    expect(nextEvidenceStep(makeControl({ ...unchecked, verification: 'verified' }), 'approve')).toBeNull()
    expect(nextEvidenceStep(makeControl({ ...unchecked, status: 'rejected' }), 'approve')).toBeNull()
    expect(nextEvidenceStep(makeControl({ ...unchecked, canSeeProof: false }), 'approve')).toBeNull()
  })
})

describe('the Verification line of a control card', () => {
  it('shows once the control is implemented', () => {
    expect(showsVerification(makeControl(unchecked), 0)).toBe(true)
    expect(showsVerification(makeControl({ ...unchecked, status: 'in-progress' }), 0)).toBe(false)
    expect(showsVerification(makeControl({ status: 'rejected', verification: 'not-applicable' }), 0)).toBe(false)
  })

  it('shows before that when the control fails or evidence waits', () => {
    expect(showsVerification(makeControl({ status: 'in-progress', verification: 'failing' }), 0)).toBe(true)
    expect(showsVerification(makeControl({ ...unchecked, status: 'proposed' }), 1)).toBe(true)
  })
})
