import { useState, type ReactNode } from 'react'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { TextField } from '@/features/organization/components/TextField'
import {
  COMPONENT_CATEGORY_LABELS,
  COMPONENT_KINDS,
  type ByHandComponent,
  type ComponentCategory,
} from '@/features/libraries/types/libraries'
import { DescriptionField, EntryForm } from './EntryForm'

export function ComponentEntryForm({
  entry,
  title,
  tabs,
  onClose,
}: {
  entry?: ByHandComponent
  title: string
  tabs?: ReactNode
  onClose: () => void
}) {
  const [form, setForm] = useState({
    name: entry?.name ?? '',
    description: entry?.description ?? '',
    category: entry?.category ?? ('process' as ComponentCategory),
    kind: entry?.kind ?? '',
    componentType: entry?.componentType ?? '',
    provider: entry?.provider ?? '',
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })

  return (
    <EntryForm
      type="components"
      entryId={entry?.id}
      title={title}
      tabs={tabs}
      data={form}
      canSubmit={Boolean(form.name.trim() && form.componentType.trim())}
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
        value={form.category}
        choices={Object.entries(COMPONENT_CATEGORY_LABELS).map(([value, label]) => ({
          value,
          label,
        }))}
        onChange={(value) => change({ category: value as ComponentCategory })}
      />
      <TextField
        label="Component type"
        hint="Such as database, compute or auth."
        value={form.componentType}
        onChange={(event) => change({ componentType: event.target.value })}
        maxLength={100}
        required
      />
      <ChoiceField
        label="Kind"
        value={form.kind || NONE}
        choices={[
          { value: NONE, label: 'From the category' },
          ...COMPONENT_KINDS.map((kind) => ({ value: kind, label: kind })),
        ]}
        onChange={(value) => change({ kind: value === NONE ? '' : value })}
      />
      <TextField
        label="Provider"
        value={form.provider}
        onChange={(event) => change({ provider: event.target.value })}
        maxLength={100}
      />
    </EntryForm>
  )
}
