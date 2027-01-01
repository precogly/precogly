/** Shared by every screen that shows a control. backend/apps/controls/serializers.py */

import i18n from '@/i18n'
import type { Person } from '@/features/organization/types/organization'

export type ControlStatus =
  | 'recommended'
  | 'proposed'
  | 'approved'
  | 'planned'
  | 'in-progress'
  | 'implemented'
  | 'rejected'
  | 'decommissioned'

/** Worked out from evidence, never set by a person. */
export type Verification = 'verified' | 'failing' | 'not-checked' | 'not-applicable'

/** What everyone who can reach a control sees, also without its evidence. */
export interface ControlSummary {
  id: number
  number: number
  /** C9 */
  displayNumber: string
  name: string
  portfolioItem: number
  itemName: string
  status: ControlStatus
  verification: Verification
  evidenceFrom: string | null
}

/** An owner is a person or a name, never both. */
export interface Owned {
  owner: number | null
  ownerName: string
  ownerPerson: Person | null
}

export const CONTROL_STATUS_LABELS: Record<ControlStatus, string> = {
  get recommended() {
    return i18n.t('common:controlStatusLabels.recommended')
  },
  get proposed() {
    return i18n.t('common:controlStatusLabels.proposed')
  },
  get approved() {
    return i18n.t('common:controlStatusLabels.approved')
  },
  get planned() {
    return i18n.t('common:controlStatusLabels.planned')
  },
  get 'in-progress'() {
    return i18n.t('common:controlStatusLabels.inProgress')
  },
  get implemented() {
    return i18n.t('common:controlStatusLabels.implemented')
  },
  get rejected() {
    return i18n.t('common:controlStatusLabels.rejected')
  },
  get decommissioned() {
    return i18n.t('common:controlStatusLabels.decommissioned')
  },
}

export const VERIFICATION_LABELS: Record<Verification, string> = {
  get verified() {
    return i18n.t('common:verificationLabels.verified')
  },
  get failing() {
    return i18n.t('common:verificationLabels.failing')
  },
  get 'not-checked'() {
    return i18n.t('common:verificationLabels.notChecked')
  },
  get 'not-applicable'() {
    return i18n.t('common:verificationLabels.notApplicable')
  },
}
