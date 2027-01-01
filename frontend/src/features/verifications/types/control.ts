/** backend/apps/controls/serializers.py */

import i18n from '@/i18n'
import type { Person } from '@/features/organization/types/organization'
import type { ControlStatus, ControlSummary, Owned } from '@/types/verification'

export type ControlCategory =
  | 'preventive'
  | 'detective'
  | 'corrective'
  | 'compensating'
  | 'deterrent'
  | 'recovery'

export interface SatisfiedRequirement {
  id: number
  code: string
  framework: string
  name: string
  description: string
}

export interface MitigatedThreat {
  link: number
  threat: number
  displayNumber: string
  name: string
  threatModel: number
  threatModelName: string
}

export type ChangeKind = 'reject' | 'decommission' | 'unlink-requirement' | 'close-requirement'

export interface Control extends ControlSummary, Owned {
  refId: string
  description: string
  category: ControlCategory | ''
  countermeasureLibrary: number | null
  countermeasureName: string | null
  countermeasureKey: string
  effectiveness: number | null
  implementedByParties: string[]
  satisfies: SatisfiedRequirement[]
  mitigates: MitigatedThreat[]
  optedOutHere: boolean
  awaitingReview: number
  canEdit: boolean
  canSeeProof: boolean
  /** Such a control is taken out of use, and its record kept. */
  hasReviewedEvidence: boolean
  waitingChange: { id: number; change: ChangeKind } | null
  createdAt: string
  updatedAt: string
}

export type ControlInput = Partial<
  Pick<
    Control,
    | 'name'
    | 'description'
    | 'category'
    | 'status'
    | 'effectiveness'
    | 'implementedByParties'
    | 'owner'
    | 'ownerName'
  >
>

export interface CreateControlInput extends ControlInput {
  portfolioItem: number
  countermeasureLibrary?: number | null
  separate?: boolean
  reopen?: boolean
  requirementIds?: number[]
}

/** `created` is false when a control from the same countermeasure was there. */
export type CreatedControl = Control & { created: boolean }

export interface LibraryCountermeasure {
  id: number
  name: string
  description: string
  category: ControlCategory | ''
}

export type DecisionState = 'proposed' | 'approved' | 'rejected'
export type ApprovalMethod = '' | 'second-person' | 'self' | 'admin-override'

interface Decision {
  id: number
  portfolioItem: number | null
  control: number | null
  controlLabel: string
  requirement: number | null
  requirementLabel: string
  reason: string
  state: DecisionState
  submittedBy: Person | null
  submittedAt: string
  decidedBy: Person | null
  decidedAt: string | null
  approvalMethod: ApprovalMethod
  overrideReason: string
  decisionComment: string
}

export interface ChangeRequest extends Decision {
  /** The item whose approvers decide. */
  decidedOnItem: number
  change: ChangeKind
}

export interface OptOut extends Decision {
  portfolioItem: number
  itemName: string
  endedAt: string | null
}

export interface DecideInput {
  id: number
  approve: boolean
  comment?: string
  overrideReason?: string
}

/** A 202 answer: nothing changed yet. */
export type MaybeWaiting<Row> = Row & { waitingForApproval?: ChangeRequest }

export const CHANGE_LABELS: Record<ChangeKind, string> = {
  get reject() {
    return i18n.t('verifications:changeLabels.reject')
  },
  get decommission() {
    return i18n.t('verifications:changeLabels.decommission')
  },
  get 'unlink-requirement'() {
    return i18n.t('verifications:changeLabels.unlinkRequirement')
  },
  get 'close-requirement'() {
    return i18n.t('verifications:changeLabels.closeRequirement')
  },
}

export const CATEGORY_LABELS: Record<ControlCategory, string> = {
  get preventive() {
    return i18n.t('verifications:categoryLabels.preventive')
  },
  get detective() {
    return i18n.t('verifications:categoryLabels.detective')
  },
  get corrective() {
    return i18n.t('verifications:categoryLabels.corrective')
  },
  get compensating() {
    return i18n.t('verifications:categoryLabels.compensating')
  },
  get deterrent() {
    return i18n.t('verifications:categoryLabels.deterrent')
  },
  get recovery() {
    return i18n.t('verifications:categoryLabels.recovery')
  },
}

export const STOPPED_STATUSES: ControlStatus[] = ['rejected', 'decommissioned']
