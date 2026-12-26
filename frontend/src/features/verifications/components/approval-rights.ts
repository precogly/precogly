import type { SecondApprover } from '@/features/organization/types/organization'

export type ApprovalRight = 'approve' | 'override' | 'none'

/** What someone with Approve may do with a submission, per the Second approver setting. */
export function approvalRight(
  submittedById: number | undefined,
  userId: number | undefined,
  secondApprover: SecondApprover | undefined,
  isAdmin: boolean
): ApprovalRight {
  if (submittedById !== userId || secondApprover === 'off') return 'approve'
  return secondApprover === 'admin-override' && isAdmin ? 'override' : 'none'
}
