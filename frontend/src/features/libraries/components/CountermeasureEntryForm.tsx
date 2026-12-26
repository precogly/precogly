import { useState, type ReactNode } from 'react'
import { ChoiceField, NONE, type Choice } from '@/features/organization/components/ChoiceField'
import { TextField } from '@/features/organization/components/TextField'
import {
  CONTROL_CATEGORY_LABELS,
  COST_LABELS,
  type ByHandCountermeasure,
  type ControlCategory,
  type CountermeasureCost,
} from '@/features/libraries/types/libraries'
import { DescriptionField, EntryForm } from './EntryForm'
import { EntryPicker } from './EntryPicker'
import { useRequirementOptions, useThreatOptions } from './useEntryOptions'

function choicesOf(labels: Record<string, string>): Choice[] {
  return [
    { value: NONE, label: 'Not set' },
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
  const [form, setForm] = useState({
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    category: entry?.category ?? ('' as ControlCategory | ''),
    cost: entry?.cost ?? ('' as CountermeasureCost | ''),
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
        label="Name"
        value={form.name}
        onChange={(event) => change({ name: event.target.value })}
        required
      />
      <DescriptionField value={form.description} onChange={(description) => change({ description })} />
      <ChoiceField
        label="Category"
        value={form.category || NONE}
        choices={choicesOf(CONTROL_CATEGORY_LABELS)}
        onChange={(value) =>
          change({ category: value === NONE ? '' : (value as ControlCategory) })
        }
      />
      <ChoiceField
        label="Cost"
        value={form.cost || NONE}
        choices={choicesOf(COST_LABELS)}
        onChange={(value) => change({ cost: value === NONE ? '' : (value as CountermeasureCost) })}
      />
      <EntryPicker
        label="Stops threats"
        options={threats}
        selected={form.threats}
        onChange={(selected) => change({ threats: selected })}
      />
      <EntryPicker
        label="Satisfies requirements"
        options={requirements}
        selected={form.requirements}
        onChange={(selected) => change({ requirements: selected })}
      />
    </EntryForm>
  )
}
