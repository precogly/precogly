import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { OwnerField } from '@/components/shared/OwnerField'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import { useBusinessObjectives } from '@/features/portfolio/api/business-objectives'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useLinkable, useSaveRisk } from '../api/risks'
import { wordLabel } from '../lib/labels'
import { prefillThreat } from '../lib/ratings'
import {
  METHOD_LABELS,
  RISK_DOMAINS,
  RISK_STATUS_LABELS,
  THREAT_STATUS_LABELS,
  type LinkedThreat,
  type Methodology,
  type Risk,
  type RiskDetail,
  type RiskInput,
  type RiskStatus,
} from '../types/risk'
import { CheckList } from './CheckList'
import { LevelField, ManualFields, MatrixFields, OwaspFields } from './RatingFields'
import { TextAreaField } from './TextAreaField'

const choicesOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }))

function startingForm(risk: Risk | undefined) {
  return {
    name: risk?.name ?? '',
    statement: risk?.statement ?? '',
    description: risk?.description ?? '',
    domains: risk?.domains ?? [],
    status: risk?.status ?? ('identified' as RiskStatus),
    owner: risk?.owner ?? null,
    ownerName: risk?.ownerName ?? '',
    threatIds: risk?.threats.map((threat) => threat.id) ?? [],
    businessObjectiveIds: risk?.businessObjectives.map((objective) => objective.id) ?? [],
    methodology: risk?.methodology ?? ('qualitative-matrix' as Methodology),
    rationale: risk?.rationale ?? '',
    inherentLikelihood: risk?.inherentLikelihood ?? null,
    inherentImpact: risk?.inherentImpact ?? null,
    inherentOwaspVector: risk?.inherentOwaspVector ?? '',
    manualInherentLevel: risk?.manualInherentLevel ?? '',
    manualResidualLevel: risk?.manualResidualLevel ?? '',
    targetLevel: risk?.targetLevel ?? '',
  } satisfies RiskInput
}

export function RiskFormDialog({
  item,
  risk,
  onClose,
  onSaved,
}: {
  item: PortfolioItem
  /** Without it: a new risk. */
  risk?: RiskDetail
  onClose: () => void
  onSaved?: (risk: RiskDetail) => void
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [form, setForm] = useState(() => startingForm(risk))
  const [ratedByPerson, setRatedByPerson] = useState(false)
  const [startedFrom, setStartedFrom] = useState('')
  const save = useSaveRisk()
  const { data: linkable } = useLinkable(item.id)
  const { data: objectives = [] } = useBusinessObjectives(item.id)
  const change = (changes: RiskInput) => setForm((current) => ({ ...current, ...changes }))

  // A linked threat of a retired model is not offered, but stays linked.
  const threats: LinkedThreat[] = [
    ...(linkable?.threats ?? []),
    ...(risk?.threats.filter(
      (linked) => !linkable?.threats.some((threat) => threat.id === linked.id)
    ) ?? []),
  ]

  const chooseThreats = (threatIds: number[]) => {
    change({ threatIds })
    if (risk || ratedByPerson) return
    const worst = prefillThreat(
      linkable?.threats.filter((threat) => threatIds.includes(threat.id)) ?? []
    )
    change({
      inherentLikelihood: worst?.likelihood ?? null,
      inherentImpact: worst?.impact ?? null,
    })
    setStartedFrom(worst?.displayNumber ?? '')
  }

  const submit = () =>
    save.mutate(
      { id: risk?.id, data: risk ? form : { ...form, portfolioItem: item.id } },
      {
        onSuccess: (saved) => {
          onSaved?.(saved)
          onClose()
        },
      }
    )

  return (
    <FormDialog
      title={risk ? t('riskFormDialog.editRisk') : t('riskFormDialog.newRisk')}
      submitLabel={risk ? t('common:save') : t('riskFormDialog.addRisk')}
      isPending={save.isPending}
      canSubmit={
        !!form.name.trim() &&
        !!form.statement.trim() &&
        // The server refuses a half-filled OWASP vector.
        (form.methodology !== 'owasp-risk-rating' ||
          !form.inherentOwaspVector ||
          form.inherentOwaspVector.split('/').length === 16) &&
        (form.methodology !== 'manual' || !!form.rationale.trim())
      }
      error={save.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('riskFormDialog.name')}
        value={form.name}
        maxLength={255}
        onChange={(event) => change({ name: event.target.value })}
      />
      <TextAreaField
        label={t('riskFormDialog.statement')}
        hint={t('riskFormDialog.whatHappensToTheBusinessThe')}
        value={form.statement}
        onChange={(event) => change({ statement: event.target.value })}
      />
      <TextAreaField
        label={t('common:description')}
        value={form.description}
        onChange={(event) => change({ description: event.target.value })}
      />
      <CheckList
        label={t('riskFormDialog.domains')}
        emptyText={t('riskFormDialog.noDomains')}
        options={[...new Set([...RISK_DOMAINS, ...form.domains])].map((domain) => ({
          value: domain,
          label: wordLabel(domain),
        }))}
        selected={form.domains}
        onChange={(domains) => change({ domains })}
      />
      <CheckList
        label={t('riskFormDialog.threatens')}
        emptyText={t('riskFormDialog.noBusinessObjectivesYetAddThem')}
        options={objectives.map((objective) => ({
          value: objective.id,
          label: objective.name,
          detail: (
            <span className="text-xs text-muted-foreground">{objective.itemName}</span>
          ),
        }))}
        selected={form.businessObjectiveIds}
        onChange={(businessObjectiveIds) => change({ businessObjectiveIds })}
      />
      <div className="space-y-2">
        <label htmlFor="risk-owner" className="text-sm font-medium">
          {t('common:owner')}
        </label>
        <OwnerField
          id="risk-owner"
          portfolioItemId={item.id}
          value={form}
          currentPerson={risk?.ownerPerson}
          onChange={(owner) => change(owner)}
        />
      </div>
      <CheckList
        label={t('riskFormDialog.threatsFromTheThreatModelsOf', { name: item.name })}
        emptyText={t('riskFormDialog.noThreatsToLink')}
        options={threats.map((threat) => ({
          value: threat.id,
          label: `${threat.displayNumber} ${threat.name}`,
          detail: (
            <>
              <span className="text-xs text-muted-foreground">{threat.threatModelName}</span>
              <SeverityBadge severity={threat.severity} />
              {threat.status && (
                <Badge variant="secondary">{THREAT_STATUS_LABELS[threat.status]}</Badge>
              )}
            </>
          ),
        }))}
        selected={form.threatIds}
        onChange={chooseThreats}
      />
      <ChoiceField
        label={t('riskFormDialog.method')}
        value={form.methodology}
        choices={choicesOf(METHOD_LABELS)}
        onChange={(methodology) => change({ methodology: methodology as Methodology })}
      />
      {form.methodology === 'qualitative-matrix' && (
        <>
          <MatrixFields
            likelihood={form.inherentLikelihood}
            impact={form.inherentImpact}
            onChange={(inherentLikelihood, inherentImpact) => {
              setRatedByPerson(true)
              setStartedFrom('')
              change({ inherentLikelihood, inherentImpact })
            }}
          />
          {startedFrom && (
            <p className="text-xs text-muted-foreground">
              {t('riskFormDialog.startedFromTheWorstLinkedThreat', { startedFrom })}
            </p>
          )}
        </>
      )}
      {form.methodology === 'owasp-risk-rating' && (
        <OwaspFields
          vector={form.inherentOwaspVector}
          onChange={(inherentOwaspVector) => change({ inherentOwaspVector })}
        />
      )}
      {form.methodology === 'manual' && (
        <ManualFields
          inherent={form.manualInherentLevel}
          residual={form.manualResidualLevel}
          rationale={form.rationale}
          onChange={change}
        />
      )}
      <div className="grid grid-cols-2 gap-3">
        <LevelField
          label={t('riskFormDialog.targetOptional')}
          value={form.targetLevel}
          onChange={(targetLevel) => change({ targetLevel })}
        />
        {risk && (
          <ChoiceField
            label={t('common:status')}
            value={form.status}
            choices={choicesOf(RISK_STATUS_LABELS)}
            onChange={(status) => change({ status: status as RiskStatus })}
          />
        )}
      </div>
    </FormDialog>
  )
}
