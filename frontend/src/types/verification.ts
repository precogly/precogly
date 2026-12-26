/** Shared by every screen that shows a control. backend/apps/controls/serializers.py */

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
  recommended: 'Recommended',
  proposed: 'Proposed',
  approved: 'Approved',
  planned: 'Planned',
  'in-progress': 'In progress',
  implemented: 'Implemented',
  rejected: 'Rejected',
  decommissioned: 'Decommissioned',
}

export const VERIFICATION_LABELS: Record<Verification, string> = {
  verified: 'Verified',
  failing: 'Failing',
  'not-checked': 'Not checked',
  'not-applicable': 'Not applicable',
}
