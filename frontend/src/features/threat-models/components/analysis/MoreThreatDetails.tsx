import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MoreDetails } from '@/components/shared/MoreDetails'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MultiSelectCombobox } from '@/components/ui/multi-select-combobox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ActorPicker } from '@/features/dfd-editor/components/threat-analysis/ActorPicker'
import {
  useBusinessObjectives,
  type BusinessObjective,
} from '@/features/portfolio/api/business-objectives'
import { THREAT_ACCESS_LEVELS, THREAT_INTENTS } from '@/types/domain'
import { useDataAssets } from '../../api/data-assets'
import { useThreatPersonas, useThreatSources } from '../../api/personas'
import {
  impactLabels,
  likelihoodLabels,
  countDetails,
  type ThreatFormValues,
} from './threat-form'
import { VulnerabilityFields } from './VulnerabilityFields'

const NOT_SET = 'not-set'

interface DetailsProps {
  threatModelId: string
  portfolioItemId: number | undefined
  values: ThreatFormValues
  onChange: (changes: Partial<ThreatFormValues>) => void
}

/** Everything optional. The lists load only once it is opened. */
export function MoreThreatDetails(props: DetailsProps) {
  return (
    <MoreDetails filledIn={countDetails(props.values)}>
      <DetailFields {...props} />
    </MoreDetails>
  )
}

function DetailFields({ threatModelId, portfolioItemId, values, onChange }: DetailsProps) {
  const { t } = useTranslation('threat-models')
  const { data: personas = [] } = useThreatPersonas(threatModelId)
  const { data: dataAssets = [] } = useDataAssets(threatModelId)
  const { data: threatSources = [] } = useThreatSources()

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('detailFields.likelihood')} id="threat-likelihood">
          <OptionalSelect
            id="threat-likelihood"
            value={values.likelihood === null ? '' : String(values.likelihood)}
            options={likelihoodLabels().map((label, index) => ({ value: String(index + 1), label }))}
            onChange={(score) => onChange({ likelihood: score ? Number(score) : null })}
          />
        </Field>
        <Field label={t('detailFields.impact')} id="threat-impact">
          <OptionalSelect
            id="threat-impact"
            value={values.impact === null ? '' : String(values.impact)}
            options={impactLabels().map((label, index) => ({ value: String(index + 1), label }))}
            onChange={(score) => onChange({ impact: score ? Number(score) : null })}
          />
        </Field>
      </div>
      <Field label={t('detailFields.whatTheImpactIs')} id="threat-impact-description">
        <Input
          id="threat-impact-description"
          value={values.impactDescription}
          onChange={(event) => onChange({ impactDescription: event.target.value })}
        />
      </Field>
      <Field label={t('detailFields.attacker')} id="threat-attacker">
        <ActorPicker
          id="threat-attacker"
          threatModelId={threatModelId}
          personas={personas}
          value={{ actorPersona: values.actorPersona, threatActorText: values.threatActorText }}
          onChange={onChange}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('detailFields.intent')} id="threat-intent">
          <OptionalSelect
            id="threat-intent"
            value={values.intent}
            options={THREAT_INTENTS}
            onChange={(intent) => onChange({ intent })}
          />
        </Field>
        <Field label={t('detailFields.accessNeeded')} id="threat-access">
          <OptionalSelect
            id="threat-access"
            value={values.accessLevel}
            options={THREAT_ACCESS_LEVELS}
            onChange={(accessLevel) => onChange({ accessLevel })}
          />
        </Field>
      </div>
      <PickSeveral
        label={t('detailFields.dataAtStake')}
        rows={dataAssets}
        picked={values.dataAtStake}
        onChange={(dataAtStake) => onChange({ dataAtStake })}
      />
      {portfolioItemId !== undefined && (
        <ObjectivesField
          portfolioItemId={portfolioItemId}
          picked={values.businessObjectiveIds}
          onChange={(businessObjectiveIds) => onChange({ businessObjectiveIds })}
        />
      )}
      <PickSeveral
        label={t('detailFields.threatSources')}
        rows={threatSources}
        picked={values.threatSourceIds}
        onChange={(threatSourceIds) => onChange({ threatSourceIds })}
      />
      <VulnerabilityFields
        vulnerabilities={values.vulnerabilities}
        onChange={(vulnerabilities) => onChange({ vulnerabilities })}
      />
    </>
  )
}

function ObjectivesField({
  portfolioItemId,
  picked,
  onChange,
}: {
  portfolioItemId: number
  picked: number[]
  onChange: (ids: number[]) => void
}) {
  const { t } = useTranslation('threat-models')
  const { data: objectives = [] } = useBusinessObjectives(portfolioItemId)
  return (
    <PickSeveral<BusinessObjective>
      label={t('objectivesField.businessObjectives')}
      rows={objectives}
      picked={picked}
      onChange={onChange}
    />
  )
}

/** Nothing to pick from: nothing to show. */
function PickSeveral<Row extends { id: number; name: string }>({
  label,
  rows,
  picked,
  onChange,
}: {
  label: string
  rows: Row[]
  picked: number[]
  onChange: (ids: number[]) => void
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  if (rows.length === 0) return null
  return (
    <Field label={label}>
      <MultiSelectCombobox
        options={rows.map((row) => ({ value: String(row.id), label: row.name }))}
        selected={picked.map(String)}
        onChange={(ids) => onChange(ids.map(Number))}
        placeholder={t('pickSeveral.pick')}
        searchPlaceholder={t('common:search')}
        emptyMessage={t('pickSeveral.nothingMatches')}
      />
    </Field>
  )
}

function Field({ label, id, children }: { label: string; id?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

function OptionalSelect<Choice extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string
  value: Choice | ''
  options: Array<{ value: Choice; label: string }>
  onChange: (value: Choice | '') => void
}) {
  const { t } = useTranslation('threat-models')
  return (
    <Select
      value={value || NOT_SET}
      onValueChange={(picked) => onChange(picked === NOT_SET ? '' : (picked as Choice))}
    >
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NOT_SET}>{t('optionalSelect.notSet')}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
