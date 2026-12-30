import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { BADGE_SELECT_CLASS } from '@/components/shared/badge-select'
import { cn } from '@/lib/utils'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { errorMessage } from '@/lib/error-message'
import { CONTROL_STATUS_LABELS, type ControlStatus, type ControlSummary } from '@/types/verification'
import { announceChange } from '../../api/approvals'
import { useChangeStatus } from '../../api/controls'
import { losesProofText, losesProof, statusChoices } from './control-status'

/** The implementation status, set where the control is listed. */
export function ControlStatusSelect({ control }: { control: ControlSummary }) {
  const { t } = useTranslation('verifications')
  const [asking, setAsking] = useState<ControlStatus | null>(null)
  const changeStatus = useChangeStatus()

  const save = (status: ControlStatus) =>
    changeStatus.mutate(
      { id: control.id, status },
      {
        onSuccess: (response) => {
          announceChange(
            response,
            t('controlStatusSelect.isNow', { displayNumber: control.displayNumber, controlStatus: CONTROL_STATUS_LABELS[status] })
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
          className={cn(BADGE_SELECT_CLASS, 'bg-secondary text-secondary-foreground')}
          title={t('controlStatusSelect.implementationStatus')}
          aria-label={t('controlStatusSelect.implementationStatusOf', { displayNumber: control.displayNumber })}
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
          title={t('controlStatusSelect.changeTo', { displayNumber: control.displayNumber, controlStatus: CONTROL_STATUS_LABELS[asking] })}
          description={losesProofText()}
          confirmLabel={t('controlStatusSelect.change')}
          isPending={changeStatus.isPending}
          error={null}
          onConfirm={() => save(asking)}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  )
}
