import {
  CONTROL_STATUS_LABELS,
  type ControlStatus,
  type ControlSummary,
} from '@/types/verification'

/** What a person sets by hand. Rejected and Decommissioned are what
 *  Delete leaves behind. Recommended and Planned come only from files. */
const STATUS_NOTES: Partial<Record<ControlStatus, string>> = {
  proposed: 'Someone suggests it',
  approved: 'Agreed: the right control',
  'in-progress': 'Being built',
  implemented: 'In place',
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

export const LOSES_PROOF_TEXT =
  'It stops being Verified. When it is implemented again, it needs new evidence.'

/** Deleting a control with reviewed evidence keeps its record: Decommissioned
 *  when it was in place, Rejected when it never was. */
export function statusWhenKept(status: ControlStatus): 'rejected' | 'decommissioned' {
  return status === 'implemented' ? 'decommissioned' : 'rejected'
}
