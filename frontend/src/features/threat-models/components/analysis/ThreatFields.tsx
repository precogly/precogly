import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { TargetPicker } from '@/features/dfd-editor/components/threat-analysis/TargetPicker'
import { TaxonomyCategoryPicker } from '@/features/dfd-editor/components/threat-analysis/TaxonomyCategoryPicker'
import type { TaxonomyEntry } from '@/types/domain'
import { TRIAGE_STATUSES, type TriageStatus } from '@/types/triage'
import type { TargetRef } from '../../types/threat'
import { MoreThreatDetails } from './MoreThreatDetails'
import { SeveritySelect } from './SeveritySelect'
import { hasPlace, lacksRationale, severityFrom, type ThreatFormValues } from './threat-form'

/** The guest editor's threat form: the same fields for adding and editing, in
 *  the diagram editor and in Threat Analysis. */
export function ThreatFields({
  threatModelId,
  portfolioItemId,
  values,
  onChange,
  suggestedTargets,
  knownTaxonomies,
}: {
  threatModelId: string
  portfolioItemId: number | undefined
  values: ThreatFormValues
  onChange: (changes: Partial<ThreatFormValues>) => void
  suggestedTargets?: TargetRef[]
  /** Those the threat has already, even when the packs no longer bring them. */
  knownTaxonomies?: TaxonomyEntry[]
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const scored = severityFrom(values.likelihood, values.impact)

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="threat-name">{t('threatFields.name')}</Label>
        <Input
          id="threat-name"
          autoFocus
          maxLength={255}
          value={values.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="threat-description">{t('common:description')}</Label>
        <Textarea
          id="threat-description"
          rows={3}
          value={values.description}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </div>

      <PlaceField
        threatModelId={threatModelId}
        values={values}
        onChange={onChange}
        suggestedTargets={suggestedTargets}
      />

      <div className="space-y-2">
        <Label htmlFor="threat-severity">{t('common:severity')}</Label>
        <SeveritySelect
          id="threat-severity"
          value={scored ?? values.severity}
          disabled={scored !== null}
          onChange={(severity) => onChange({ severity })}
        />
        {scored !== null && (
          <p className="text-xs text-muted-foreground">
            {t('threatFields.fromLikelihoodAndImpactClearOne')}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label>{t('threatFields.taxonomies')}</Label>
        <TaxonomyCategoryPicker
          threatModelId={threatModelId}
          value={values.taxonomyEntryIds}
          onChange={(taxonomyEntryIds) => onChange({ taxonomyEntryIds })}
          knownEntries={knownTaxonomies}
        />
      </div>

      <TriageFields values={values} onChange={onChange} />

      <MoreThreatDetails
        threatModelId={threatModelId}
        portfolioItemId={portfolioItemId}
        values={values}
        onChange={onChange}
      />
    </>
  )
}

export function PlaceField({
  threatModelId,
  values,
  onChange,
  suggestedTargets,
}: {
  threatModelId: string
  values: Pick<ThreatFormValues, 'targets' | 'wholeSystem'>
  onChange: (changes: Partial<ThreatFormValues>) => void
  suggestedTargets?: TargetRef[]
}) {
  const { t } = useTranslation('threat-models')
  return (
    <div className="space-y-2">
      <Label>{t('placeField.appliesTo')}</Label>
      <TargetPicker
        threatModelId={threatModelId}
        value={values.targets}
        onChange={(targets) => onChange({ targets })}
        allowWholeSystem
        wholeSystem={values.wholeSystem}
        onWholeSystemChange={(wholeSystem) => onChange({ wholeSystem })}
        suggestedTargets={suggestedTargets}
        idPrefix="threat"
      />
      {!hasPlace(values) && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          {t('placeField.pickAtLeastOnePlaceOr')}
        </p>
      )}
    </div>
  )
}

export function TriageFields({
  values,
  onChange,
}: {
  values: Pick<ThreatFormValues, 'triageStatus' | 'decisionRationale'>
  onChange: (changes: Partial<ThreatFormValues>) => void
}) {
  const { t } = useTranslation('threat-models')
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="threat-triage">{t('triageFields.triage')}</Label>
        <Select
          value={values.triageStatus}
          onValueChange={(status) => onChange({ triageStatus: status as TriageStatus })}
        >
          <SelectTrigger id="threat-triage">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRIAGE_STATUSES.map((status) => (
              <SelectItem key={status.value} value={status.value}>
                {status.label}
                <span className="ml-2 text-xs text-muted-foreground">{status.description}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {values.triageStatus !== 'open' && (
        <div className="space-y-2">
          <Label htmlFor="threat-rationale">{t('triageFields.rationale')}</Label>
          <Textarea
            id="threat-rationale"
            rows={2}
            placeholder={t('triageFields.whyThisDecision')}
            value={values.decisionRationale}
            onChange={(event) => onChange({ decisionRationale: event.target.value })}
          />
          {lacksRationale(values) && (
            <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {t('triageFields.theNextVersionCantBeAttested')}
            </p>
          )}
        </div>
      )}
    </>
  )
}
