import type { AccessLevel } from '@/features/organization/types/organization'
import { STOPPED_STATUSES, type Control } from '../../types/control'

export type EvidenceStep = 'add' | 'review' | 'awaiting' | null

/** Verification says nothing yet about a control that isn't in place, unless it
 *  fails or someone has to look at its evidence. */
export function showsVerification(
  control: Pick<Control, 'status' | 'verification'>,
  awaitingReview: number
): boolean {
  if (STOPPED_STATUSES.includes(control.status)) return false
  return (
    control.status === 'implemented' || control.verification === 'failing' || awaitingReview > 0
  )
}

/** `level` is the person's level on Verifications where the control belongs. */
export function nextEvidenceStep(
  control: Pick<Control, 'status' | 'verification' | 'awaitingReview' | 'canSeeProof'>,
  level: AccessLevel | undefined
): EvidenceStep {
  if (!control.canSeeProof || STOPPED_STATUSES.includes(control.status)) return null
  if (control.awaitingReview > 0) return level === 'approve' ? 'review' : 'awaiting'
  if (control.status !== 'implemented') return null
  if (control.verification !== 'not-checked' && control.verification !== 'failing') return null
  return level === 'write' || level === 'approve' ? 'add' : null
}
