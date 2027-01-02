import i18n from '@/i18n'
import {
  CONTROL_STATUS_LABELS,
  type ControlStatus,
  type ControlSummary,
} from '@/types/verification'

/** What a person sets by hand. Rejected and Decommissioned are what
 *  Delete leaves behind. Recommended and Planned come only from files. */
const STATUS_NOTES: Partial<Record<ControlStatus, string>> = {
  get proposed() {
    return i18n.t('verifications:statusNotes.proposed')
  },
  get approved() {
    return i18n.t('verifications:statusNotes.approved')
  },
  get 'in-progress'() {
    return i18n.t('verifications:statusNotes.inProgress')
  },
  get implemented() {
    return i18n.t('verifications:statusNotes.implemented')
  },
}

/** The statuses to pick from, and the one it has now if that is another. */
export function statusChoices(current: ControlStatus) {
  return (Object.keys(CONTROL_STATUS_LABELS) as ControlStatus[])
    .filter((status) => status in STATUS_NOTES || status === current)
    .map((status) => ({
      value: status,
      label: CONTROL_STATUS_LABELS[status],
      note: STATUS_NOTES[status],
    }))
}

/** A control that is no longer Implemented needs new proof once it is again. */
export function losesProof(
  control: Pick<ControlSummary, 'status' | 'verification'>,
  nextStatus: ControlStatus
): boolean {
  return (
    control.verification === 'verified' &&
    control.status === 'implemented' &&
    nextStatus !== 'implemented'
  )
}

export const losesProofText = () => i18n.t('verifications:controlStatus.losesProof')

/** Deleting a control with reviewed evidence keeps its record: Decommissioned
 *  when it was in place, Rejected when it never was. */
export function statusWhenKept(status: ControlStatus): 'rejected' | 'decommissioned' {
  return status === 'implemented' ? 'decommissioned' : 'rejected'
}
