import type { SecondApprover } from '@/features/organization/types/organization'
import type { Assessment, FrozenRisk, Risk } from '../types/risk'
import { severityRank } from './ratings'

/** A submitted assessment is a frozen copy, whatever level the person has. */
export function assessmentActions(assessment: Assessment) {
  const open = !assessment.isFrozen
  const waiting = assessment.status === 'completed'
  return {
    change: open && assessment.canEdit,
    decide: waiting && assessment.canApprove,
    download: assessment.isFrozen,
  }
}

export type ApprovalRule = 'approve' | 'needs-reason' | 'not-allowed'

/** May this person approve, given who submitted it? The server decides again. */
export function approvalRule({
  submittedById,
  personId,
  isAdmin,
  secondApprover,
}: {
  submittedById: number | undefined
  personId: number | undefined
  isAdmin: boolean
  secondApprover: SecondApprover
}): ApprovalRule {
  if (submittedById !== personId || secondApprover === 'off') return 'approve'
  return secondApprover === 'admin-override' && isAdmin ? 'needs-reason' : 'not-allowed'
}

export interface AssessedRisk {
  key: string
  name: string
  residual: Risk['residual']['level']
  target: Risk['targetLevel']
}

export function fromLive(risk: Risk): AssessedRisk {
  return {
    key: String(risk.id),
    name: risk.name,
    residual: risk.residual.level,
    target: risk.targetLevel,
  }
}

export function fromFrozen(risk: FrozenRisk): AssessedRisk {
  return {
    key: risk.refId,
    name: risk.name,
    residual: risk.residualRisk?.score.level ?? '',
    target: risk.targetRisk?.score.level ?? '',
  }
}

export function isAboveTarget(risk: AssessedRisk): boolean {
  return !!risk.target && severityRank(risk.residual) > severityRank(risk.target)
}

/** One entry per line of a text box. */
export function lines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}
