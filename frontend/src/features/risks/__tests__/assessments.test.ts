import { describe, expect, it } from 'vitest'
import { approvalRule, assessmentActions } from '../lib/assessments'
import { missingReason } from '../lib/responses'
import { riskTabView } from '../lib/views'
import type { Assessment, AssessmentStatus } from '../types/risk'

const assessment = (status: AssessmentStatus) =>
  ({
    status,
    isFrozen: !['draft', 'in-progress'].includes(status),
    canEdit: true,
    canApprove: true,
  }) as Assessment

describe('a submitted assessment', () => {
  it('cannot be edited, even by someone who may write', () => {
    for (const status of ['completed', 'approved', 'superseded'] as const) {
      expect(assessmentActions(assessment(status)).change).toBe(false)
    }
    expect(assessmentActions(assessment('in-progress')).change).toBe(true)
  })

  it('is decided only while it waits', () => {
    expect(assessmentActions(assessment('completed')).decide).toBe(true)
    expect(assessmentActions(assessment('approved')).decide).toBe(false)
  })

  it('follows the second approver setting for the submitter', () => {
    const own = { submittedById: 4, personId: 4 }
    expect(approvalRule({ ...own, isAdmin: false, secondApprover: 'off' })).toBe('approve')
    expect(approvalRule({ ...own, isAdmin: true, secondApprover: 'admin-override' })).toBe(
      'needs-reason'
    )
    expect(approvalRule({ ...own, isAdmin: true, secondApprover: 'strict' })).toBe('not-allowed')
    expect(
      approvalRule({ submittedById: 4, personId: 5, isAdmin: false, secondApprover: 'strict' })
    ).toBe('approve')
  })
})

describe('responses', () => {
  it('need a reason to accept a risk', () => {
    expect(missingReason('accept', '  ')).toBe(true)
    expect(missingReason('accept', 'Rebuilt nightly')).toBe(false)
    expect(missingReason('reduce', '')).toBe(false)
  })
})

describe('the tab address', () => {
  it('opens the risk or the assessment it names', () => {
    expect(riskTabView('risks', '31')).toEqual({ list: 'risks', riskId: 31 })
    expect(riskTabView('assessments', '5')).toEqual({ list: 'assessments', assessmentId: 5 })
    expect(riskTabView(undefined, undefined)).toEqual({ list: 'risks', riskId: undefined })
  })
})
