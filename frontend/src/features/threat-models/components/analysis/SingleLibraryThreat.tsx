import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import type { TargetRef } from '../../types/threat'
import { SeveritySelect } from './SeveritySelect'
import { PlaceField } from './ThreatFields'
import type { ThreatFormValues } from './threat-form'

/** Check where the picked threat applies, then add it. The rest can wait. */
export function SingleLibraryThreat({
  threatModelId,
  values,
  packName,
  suggestedTargets,
  onChange,
}: {
  threatModelId: string
  values: Pick<ThreatFormValues, 'targets' | 'wholeSystem' | 'severity'>
  /** The pack the severity comes from, until someone changes it. */
  packName: string | null
  suggestedTargets?: TargetRef[]
  onChange: (changes: Partial<ThreatFormValues>) => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  return (
    <>
      <PlaceField
        threatModelId={threatModelId}
        values={values}
        suggestedTargets={suggestedTargets}
        onChange={onChange}
      />
      <div className="space-y-2">
        <Label htmlFor="library-threat-severity">{t('common:severity')}</Label>
        <SeveritySelect
          id="library-threat-severity"
          value={values.severity}
          onChange={(severity) => onChange({ severity })}
        />
        {packName && values.severity && (
          <p className="text-xs text-muted-foreground">{t('singleLibraryThreat.from', { packName })}</p>
        )}
      </div>
    </>
  )
}
