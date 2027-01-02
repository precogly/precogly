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
import { FormDialog } from '@/features/organization/components/FormDialog'
import { errorMessage } from '@/lib/error-message'
import { cn } from '@/lib/utils'
import {
  RATIONALE_REQUIRED_STATUSES,
  TRIAGE_STATUSES,
  type TriageStatus,
} from '@/types/triage'
import { useUpdateThreat } from '../../api/threats'
import type { Threat } from '../../types/threat'
import { TriageFields } from './ThreatFields'

/** Triage from the card. Setting a threat aside first asks why. */
export function TriageSelect({ threat }: { threat: Threat }) {
  const { t } = useTranslation('threat-models')
  const [asking, setAsking] = useState<TriageStatus | null>(null)
  const updateThreat = useUpdateThreat()

  const pick = (status: TriageStatus) => {
    if (RATIONALE_REQUIRED_STATUSES.includes(status)) return setAsking(status)
    updateThreat.mutate(
      { id: threat.id, data: { triageStatus: status } },
      { onError: (error) => toast.error(errorMessage(error)) }
    )
  }

  return (
    <>
      <Select value={threat.triageStatus} onValueChange={(value) => pick(value as TriageStatus)}>
        <SelectTrigger
          size="sm"
          className={cn(BADGE_SELECT_CLASS, 'bg-secondary text-secondary-foreground')}
          aria-label={t('triageSelect.triageOf', { displayNumber: threat.displayNumber })}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {TRIAGE_STATUSES.map((status) => (
            <SelectItem key={status.value} value={status.value}>
              {status.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {asking && <TriageDialog threat={threat} status={asking} onClose={() => setAsking(null)} />}
    </>
  )
}

export function TriageDialog({
  threat,
  status,
  onClose,
}: {
  threat: Threat
  status: TriageStatus
  onClose: () => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [values, setValues] = useState({
    triageStatus: status,
    decisionRationale: threat.decisionRationale,
  })
  const updateThreat = useUpdateThreat()
  return (
    <FormDialog
      values={values}
      title={t('triageDialog.triage', { displayNumber: threat.displayNumber })}
      description={threat.name}
      submitLabel={t('common:save')}
      isPending={updateThreat.isPending}
      error={updateThreat.error}
      onSubmit={() =>
        updateThreat.mutate({ id: threat.id, data: values }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <TriageFields
        values={values}
        onChange={({ triageStatus, decisionRationale }) =>
          setValues((current) => ({
            triageStatus: triageStatus ?? current.triageStatus,
            decisionRationale: decisionRationale ?? current.decisionRationale,
          }))
        }
      />
    </FormDialog>
  )
}
