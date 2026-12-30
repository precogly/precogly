import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'

const NOT_RATED = 'not-rated'

export function SeveritySelect({
  id,
  value,
  disabled,
  onChange,
}: {
  id: string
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
      <SelectTrigger id={id}>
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
