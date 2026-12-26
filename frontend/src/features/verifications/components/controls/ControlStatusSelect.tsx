import { useState } from 'react'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { errorMessage } from '@/lib/error-message'
import { CONTROL_STATUS_LABELS, type ControlStatus, type ControlSummary } from '@/types/verification'
import { announceChange } from '../../api/approvals'
import { useChangeStatus } from '../../api/controls'
import { LOSES_PROOF_TEXT, losesProof, statusChoices } from './control-status'

/** The implementation status, set where the control is listed. */
export function ControlStatusSelect({ control }: { control: ControlSummary }) {
  const [asking, setAsking] = useState<ControlStatus | null>(null)
  const changeStatus = useChangeStatus()

  const save = (status: ControlStatus) =>
    changeStatus.mutate(
      { id: control.id, status },
      {
        onSuccess: (response) => {
          announceChange(
            response,
            `${control.displayNumber} is now ${CONTROL_STATUS_LABELS[status]}`
          )
          setAsking(null)
        },
        onError: (error) => toast.error(errorMessage(error)),
      }
    )

  return (
    <>
      <Select
        value={control.status}
        disabled={changeStatus.isPending}
        onValueChange={(value) => {
          const status = value as ControlStatus
          if (losesProof(control, status)) setAsking(status)
          else save(status)
        }}
      >
        <SelectTrigger
          size="sm"
          className="h-7 w-auto gap-1 px-2 text-xs"
          aria-label={`Implementation status of ${control.displayNumber}`}
        >
          <SelectValue>{CONTROL_STATUS_LABELS[control.status]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {statusChoices(control.status).map(({ value, label, note }) => (
            <SelectItem key={value} value={value}>
              {label}
              {note && <span className="ml-2 text-xs text-muted-foreground">{note}</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {asking && (
        <ConfirmDialog
          title={`Change ${control.displayNumber} to ${CONTROL_STATUS_LABELS[asking]}?`}
          description={LOSES_PROOF_TEXT}
          confirmLabel="Change"
          isPending={changeStatus.isPending}
          error={null}
          onConfirm={() => save(asking)}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  )
}
