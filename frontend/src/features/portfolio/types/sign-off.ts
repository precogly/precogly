/** Names for how a threat model version was reviewed and signed. */

import type { ReviewKind, SignMethod } from '@/features/threat-models/types/core'

export type {
  ReviewKind,
  SignOff,
  ThreatModelVersion,
  VersionLine,
} from '@/features/threat-models/types/core'

export const REVIEW_KIND_LABELS: Record<ReviewKind, string> = {
  'no-concerns': 'No concerns',
  'changes-suggested': 'Changes suggested',
  'changes-requested': 'Changes requested',
  comment: 'Comment',
}

export const SIGN_METHOD_LABELS: Record<SignMethod | '', string> = {
  '': '',
  attested: 'Attested',
  'second-person': 'Approved by a second person',
  self: 'Self-approved',
  'admin-override': 'Admin override',
}
