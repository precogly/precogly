import { SeverityBadge } from '@/components/shared/StatusBadges'
import { ListState } from '@/features/organization/components/ListState'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import { useOwaspFactors } from '../api/risks'
import {
  IMPACT_LABELS,
  LIKELIHOOD_LABELS,
  matrixLevel,
  owaspScore,
  owaspValues,
  owaspVector,
} from '../lib/ratings'
import { TextAreaField } from './TextAreaField'

const scaleChoices = (labels: string[]) => [
  { value: NONE, label: 'Not set' },
  ...labels.map((label, index) => ({ value: String(index + 1), label })),
]

const levelChoices = [
  { value: NONE, label: 'Not set' },
  ...SEVERITIES.map((severity) => ({ value: severity, label: SEVERITY_LABELS[severity] })),
]

export function LevelField({
  label,
  value,
  onChange,
}: {
  label: string
  value: Severity | ''
  onChange: (value: Severity | '') => void
}) {
  return (
    <ChoiceField
      label={label}
      value={value || NONE}
      choices={levelChoices}
      onChange={(next) => onChange(next === NONE ? '' : (next as Severity))}
    />
  )
}

export function MatrixFields({
  likelihood,
  impact,
  onChange,
}: {
  likelihood: number | null
  impact: number | null
  onChange: (likelihood: number | null, impact: number | null) => void
}) {
  const numberOf = (value: string) => (value === NONE ? null : Number(value))
  const level = matrixLevel(likelihood, impact)
  return (
    <div className="grid grid-cols-2 gap-3">
      <ChoiceField
        label="Inherent likelihood"
        value={likelihood === null ? NONE : String(likelihood)}
        choices={scaleChoices(LIKELIHOOD_LABELS)}
        onChange={(value) => onChange(numberOf(value), impact)}
      />
      <ChoiceField
        label="Inherent impact"
        value={impact === null ? NONE : String(impact)}
        choices={scaleChoices(IMPACT_LABELS)}
        onChange={(value) => onChange(likelihood, numberOf(value))}
      />
      <p className="col-span-2 flex items-center gap-2 text-sm">
        Inherent: <SeverityBadge severity={level} />
        {level && <span className="text-muted-foreground">{likelihood! * impact!}</span>}
      </p>
    </div>
  )
}

export function OwaspFields({
  vector,
  onChange,
}: {
  vector: string
  onChange: (vector: string) => void
}) {
  const { data: groups, error } = useOwaspFactors()
  if (!groups) return <ListState error={error} />
  const values = owaspValues(vector)
  const score = owaspScore(groups, values)

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <fieldset key={group.group} className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">{group.label}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {group.factors.map((factor) => (
              <ChoiceField
                key={factor.name}
                label={factor.label}
                placeholder="Choose 0 to 9"
                value={String(values[factor.abbreviation] ?? '')}
                choices={factor.options.map((option) => ({
                  value: String(option.value),
                  label: option.label ? `${option.value} · ${option.label}` : String(option.value),
                }))}
                onChange={(value) =>
                  onChange(
                    owaspVector(groups, { ...values, [factor.abbreviation]: Number(value) })
                  )
                }
              />
            ))}
          </div>
        </fieldset>
      ))}
      <p className="flex flex-wrap items-center gap-2 text-sm" role="status">
        Inherent: <SeverityBadge severity={score?.level ?? ''} />
        <span className="text-muted-foreground">
          {score
            ? `likelihood ${score.likelihood} (${score.likelihoodBand}), impact ${score.impact} (${score.impactBand})`
            : 'Choose all sixteen factors to rate it.'}
        </span>
      </p>
    </div>
  )
}

export function ManualFields({
  inherent,
  residual,
  rationale,
  onChange,
}: {
  inherent: Severity | ''
  residual: Severity | ''
  rationale: string
  onChange: (changes: {
    manualInherentLevel?: Severity | ''
    manualResidualLevel?: Severity | ''
    rationale?: string
  }) => void
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <LevelField
          label="Inherent"
          value={inherent}
          onChange={(manualInherentLevel) => onChange({ manualInherentLevel })}
        />
        <LevelField
          label="Residual"
          value={residual}
          onChange={(manualResidualLevel) => onChange({ manualResidualLevel })}
        />
      </div>
      <TextAreaField
        label="Why is it rated by hand? *"
        hint="A manual rating is never recomputed."
        value={rationale}
        onChange={(event) => onChange({ rationale: event.target.value })}
      />
    </div>
  )
}
