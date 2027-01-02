import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { TextField } from '@/features/organization/components/TextField'
import type { ByHandThreat } from '@/features/libraries/types/libraries'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import { DescriptionField, EntryForm } from './EntryForm'
import { EntryPicker } from './EntryPicker'
import { useComponentOptions, useTaxonomyOptions } from './useEntryOptions'

export function ThreatEntryForm({
  entry,
  title,
  tabs,
  onClose,
}: {
  entry?: ByHandThreat
  title: string
  tabs?: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const [form, setForm] = useState({
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    components: entry?.components ?? [],
    taxonomyEntries: entry?.taxonomyEntries ?? [],
    defaultLevel: entry?.defaultLevel ?? ('medium' as Severity),
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const components = useComponentOptions(form.components)
  const taxonomyEntries = useTaxonomyOptions(form.taxonomyEntries)

  return (
    <EntryForm
      type="threats"
      entryId={entry?.id}
      title={title}
      tabs={tabs}
      data={form}
      canSubmit={Boolean(form.name.trim())}
      onClose={onClose}
    >
      <TextField
        label={t('common:name')}
        value={form.name}
        onChange={(event) => change({ name: event.target.value })}
        required
      />
      <DescriptionField value={form.description} onChange={(description) => change({ description })} />
      <EntryPicker
        label={t('threatEntryForm.appliesToComponents')}
        options={components}
        selected={form.components}
        onChange={(selected) => change({ components: selected })}
      />
      <ChoiceField
        label={t('threatEntryForm.severityItStartsWith')}
        value={form.defaultLevel}
        choices={SEVERITIES.map((level) => ({ value: level, label: SEVERITY_LABELS[level] }))}
        onChange={(value) => change({ defaultLevel: value as Severity })}
      />
      <EntryPicker
        label={t('threatEntryForm.categoriesSuchAsStrideOrCwe')}
        options={taxonomyEntries}
        selected={form.taxonomyEntries}
        onChange={(selected) => change({ taxonomyEntries: selected })}
      />
    </EntryForm>
  )
}
