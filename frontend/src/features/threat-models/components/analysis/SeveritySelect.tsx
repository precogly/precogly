import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { BADGE_SELECT_CLASS } from '@/components/shared/badge-select'
import { cn } from '@/lib/utils'
import { SEVERITIES, SEVERITY_CLASSES, SEVERITY_LABELS, type Severity } from '@/types/severity'

const NOT_RATED = 'not-rated'

export function SeveritySelect({
  id,
  label,
  asBadge = false,
  value,
  disabled,
  onChange,
}: {
  id?: string
  /** Its name, where no visible label points at it. */
  label?: string
  asBadge?: boolean
  value: Severity | ''
  disabled?: boolean
  onChange: (severity: Severity | '') => void
}) {
  const { t } = useTranslation('threat-models')
  return (
    <Select
      value={value || NOT_RATED}
      disabled={disabled}
      onValueChange={(picked) => onChange(picked === NOT_RATED ? '' : (picked as Severity))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        size={asBadge ? 'sm' : 'default'}
        className={cn(
          asBadge && BADGE_SELECT_CLASS,
          asBadge && (value ? SEVERITY_CLASSES[value] : 'bg-muted text-muted-foreground')
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NOT_RATED}>{t('severitySelect.notRated')}</SelectItem>
        {SEVERITIES.map((severity) => (
          <SelectItem key={severity} value={severity}>
            {SEVERITY_LABELS[severity]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
