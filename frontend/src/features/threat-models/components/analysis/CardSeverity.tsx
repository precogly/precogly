import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { errorMessage } from '@/lib/error-message'
import { useUpdateThreat } from '../../api/threats'
import type { Threat } from '../../types/threat'
import { SeveritySelect } from './SeveritySelect'

/** Severity on the card. Likelihood and impact together decide it, so then it
 *  can't be picked. */
export function CardSeverity({ threat, canEdit }: { threat: Threat; canEdit: boolean }) {
  const { t } = useTranslation('threat-models')
  const updateThreat = useUpdateThreat()
  const badge = <SeverityBadge severity={threat.shownSeverity} />

  if (threat.likelihood !== null && threat.impact !== null) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex rounded-full">
            {badge}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {canEdit ? t('cardSeverity.changeInDetails') : t('cardSeverity.workedOut')}
        </TooltipContent>
      </Tooltip>
    )
  }
  if (!canEdit) return badge
  return (
    <SeveritySelect
      asBadge
      label={t('cardSeverity.severityOf', { displayNumber: threat.displayNumber })}
      value={threat.severity}
      disabled={updateThreat.isPending}
      onChange={(severity) =>
        updateThreat.mutate(
          { id: threat.id, data: { severity } },
          { onError: (error) => toast.error(errorMessage(error)) }
        )
      }
    />
  )
}
