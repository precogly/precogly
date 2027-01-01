import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { ChoiceField, NONE, type Choice } from '@/features/organization/components/ChoiceField'
import { TextField } from '@/features/organization/components/TextField'
import {
  CONTROL_CATEGORY_LABELS,
  type ByHandCountermeasure,
  type ControlCategory,
} from '@/features/libraries/types/libraries'
import { DescriptionField, EntryForm } from './EntryForm'
import { EntryPicker } from './EntryPicker'
import { useRequirementOptions, useThreatOptions } from './useEntryOptions'

function choicesOf(labels: Record<string, string>): Choice[] {
  return [
    { value: NONE, label: i18n.t('libraries:countermeasureEntryForm.notSet') },
    ...Object.entries(labels).map(([value, label]) => ({ value, label })),
  ]
}

export function CountermeasureEntryForm({
  entry,
  title,
  tabs,
  onClose,
}: {
  entry?: ByHandCountermeasure
  title: string
  tabs?: ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const [form, setForm] = useState({
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    category: entry?.category ?? ('' as ControlCategory | ''),
    threats: entry?.threats ?? [],
    requirements: entry?.requirements ?? [],
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const threats = useThreatOptions(form.threats)
  const requirements = useRequirementOptions(form.requirements)

  return (
    <EntryForm
      type="countermeasures"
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
      <ChoiceField
        label={t('common:category')}
        value={form.category || NONE}
        choices={choicesOf(CONTROL_CATEGORY_LABELS)}
        onChange={(value) =>
          change({ category: value === NONE ? '' : (value as ControlCategory) })
        }
      />
      <EntryPicker
        label={t('countermeasureEntryForm.stopsThreats')}
        options={threats}
        selected={form.threats}
        onChange={(selected) => change({ threats: selected })}
      />
      <EntryPicker
        label={t('countermeasureEntryForm.satisfiesRequirements')}
        options={requirements}
        selected={form.requirements}
        onChange={(selected) => change({ requirements: selected })}
      />
    </EntryForm>
  )
}
