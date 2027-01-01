import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import { useItemPeople } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useLinkable, useSaveAssessment, useSignedVersions } from '../api/risks'
import { wordLabel } from '../lib/labels'
import {
  ASSESSMENT_TYPES,
  CADENCE_LABELS,
  type Assessment,
  type Cadence,
  type TriggersInput,
} from '../types/risk'
import { CheckList } from './CheckList'
import { TextAreaField } from './TextAreaField'

const today = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function triggersOf(assessment: Assessment | undefined): TriggersInput {
  const idsOf = (kind: 'control' | 'threat' | 'version') =>
    assessment?.triggeredBy.flatMap((trigger) =>
      trigger.kind === kind && trigger.id !== null ? [trigger.id] : []
    ) ?? []
  return { controls: idsOf('control'), threats: idsOf('threat'), versions: idsOf('version') }
}

export function AssessmentFormDialog({
  item,
  assessment,
  isFirst = false,
  onClose,
  onSaved,
}: {
  item: PortfolioItem
  /** Without it: start a new one. */
  assessment?: Assessment
  isFirst?: boolean
  onClose: () => void
  onSaved?: (assessment: Assessment) => void
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [form, setForm] = useState({
    name: assessment?.name ?? '',
    types: assessment?.types ?? ['security'],
    cadence: assessment?.cadence ?? ((isFirst ? 'initial' : 'ad-hoc') as Cadence),
    performedAt: assessment?.performedAt ?? today(),
    scope: assessment?.scope ?? '',
    assessorIds: assessment?.assessors.map((person) => person.id) ?? [],
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  // Sent only when touched: saving would otherwise drop triggers the person can't read.
  const [triggers, setTriggers] = useState<TriggersInput | null>(null)
  const chosen = triggers ?? triggersOf(assessment)
  const save = useSaveAssessment()
  const { data: people = [] } = useItemPeople(item.id)
  const { data: linkable } = useLinkable(item.id)
  const models = [
    ...new Map(
      linkable?.threats.map((threat) => [
        threat.threatModel,
        { id: threat.threatModel, name: threat.threatModelName },
      ])
    ).values(),
  ]
  const versions = useSignedVersions(models)

  const submit = () =>
    save.mutate(
      {
        id: assessment?.id,
        data: {
          ...form,
          ...(triggers ? { triggers } : {}),
          ...(assessment ? {} : { portfolioItem: item.id }),
        },
      },
      {
        onSuccess: (saved) => {
          onSaved?.(saved)
          onClose()
        },
      }
    )

  return (
    <FormDialog
      values={{ form, triggers }}
      title={assessment ? t('assessmentFormDialog.editAssessment') : t('assessmentFormDialog.newAssessment')}
      submitLabel={assessment ? t('common:save') : t('assessmentFormDialog.start')}
      isPending={save.isPending}
      canSubmit={!!form.name.trim() && form.types.length > 0 && !!form.performedAt}
      error={save.error}
      className="sm:max-w-xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label={t('assessmentFormDialog.name')}
        value={form.name}
        maxLength={255}
        onChange={(event) => change({ name: event.target.value })}
      />
      <CheckList
        label={t('assessmentFormDialog.type')}
        emptyText={t('assessmentFormDialog.noTypes')}
        options={[...new Set([...ASSESSMENT_TYPES, ...form.types])].map((type) => ({
          value: type,
          label: wordLabel(type),
        }))}
        selected={form.types}
        onChange={(types) => change({ types })}
      />
      <div className="grid grid-cols-2 gap-3">
        <ChoiceField
          label={t('assessmentFormDialog.cadence')}
          value={form.cadence}
          choices={Object.entries(CADENCE_LABELS).map(([value, label]) => ({ value, label }))}
          onChange={(cadence) => change({ cadence: cadence as Cadence })}
        />
        <TextField
          label={t('assessmentFormDialog.date')}
          type="date"
          value={form.performedAt}
          onChange={(event) => change({ performedAt: event.target.value })}
        />
      </div>
      <TextAreaField
        label={t('assessmentFormDialog.scope')}
        value={form.scope}
        onChange={(event) => change({ scope: event.target.value })}
      />
      <CheckList
        label={t('assessmentFormDialog.assessors')}
        emptyText={t('assessmentFormDialog.nobodyCanReachThisItemYet')}
        options={people.map((person) => ({ value: person.id, label: person.name || person.email }))}
        selected={form.assessorIds}
        onChange={(assessorIds) => change({ assessorIds })}
      />
      <p className="text-sm font-medium">{t('assessmentFormDialog.whatTriggeredItOptional')}</p>
      <CheckList
        label={t('common:controls')}
        emptyText={t('assessmentFormDialog.noControls')}
        options={(linkable?.controls ?? []).map((control) => ({
          value: control.id,
          label: `${control.displayNumber} ${control.name}`,
        }))}
        selected={chosen.controls}
        onChange={(controls) => setTriggers({ ...chosen, controls })}
      />
      <CheckList
        label={t('common:threats')}
        emptyText={t('assessmentFormDialog.noThreats')}
        options={(linkable?.threats ?? []).map((threat) => ({
          value: threat.id,
          label: `${threat.displayNumber} ${threat.name}`,
        }))}
        selected={chosen.threats}
        onChange={(threats) => setTriggers({ ...chosen, threats })}
      />
      <CheckList
        label={t('assessmentFormDialog.threatModelVersions')}
        emptyText={t('assessmentFormDialog.noVersions')}
        options={versions.map((version) => ({ value: version.id, label: version.label }))}
        selected={chosen.versions}
        onChange={(chosenVersions) => setTriggers({ ...chosen, versions: chosenVersions })}
      />
    </FormDialog>
  )
}
