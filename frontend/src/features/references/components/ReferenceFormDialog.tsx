import { useState } from 'react'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import { useSaveReference } from '../api'
import { canSaveReference } from '../lib/reference-text'
import type {
  ExternalReference,
  ExternalReferenceInput,
  ReferenceRelation,
  ReferenceSubject,
} from '../types'

const RELATIONS = [
  { value: 'same-as', label: 'Same record', note: 'kept in both tools' },
  { value: 'related', label: 'Related', note: 'such as a ticket or a page' },
]

export function ReferenceFormDialog({
  subject,
  reference,
  onClose,
}: {
  subject: ReferenceSubject
  /** Without one, a new reference. */
  reference?: ExternalReference
  onClose: () => void
}) {
  const [values, setValues] = useState<ExternalReferenceInput>({
    relation: reference?.relation ?? 'related',
    source: reference?.source ?? '',
    externalId: reference?.externalId ?? '',
    url: reference?.url ?? '',
  })
  const save = useSaveReference(subject)
  const change = (changes: Partial<ExternalReferenceInput>) =>
    setValues((current) => ({ ...current, ...changes }))

  return (
    <FormDialog
      title={reference ? 'Edit external reference' : 'Add external reference'}
      description="A record in another tool, such as Jira, a GRC tool or a CMDB."
      submitLabel={reference ? 'Save' : 'Add'}
      isPending={save.isPending}
      canSubmit={canSaveReference(values)}
      error={save.error}
      onSubmit={() =>
        save.mutate(
          {
            id: reference?.id,
            relation: values.relation,
            source: values.source.trim(),
            externalId: values.externalId.trim(),
            url: values.url.trim(),
          },
          { onSuccess: onClose }
        )
      }
      onClose={onClose}
    >
      <ChoiceField
        label="Relation"
        value={values.relation}
        choices={RELATIONS}
        onChange={(relation) => change({ relation: relation as ReferenceRelation })}
      />
      <TextField
        label="Source"
        placeholder="jira-acme"
        maxLength={100}
        hint="A short name for the other tool. Use the same name every time."
        value={values.source}
        onChange={(event) => change({ source: event.target.value })}
      />
      <TextField
        label="ID"
        placeholder="SEC-12"
        maxLength={500}
        hint={
          values.relation === 'related' ? 'Not needed when you only have a link.' : undefined
        }
        value={values.externalId}
        onChange={(event) => change({ externalId: event.target.value })}
      />
      <TextField
        label="Link"
        type="url"
        placeholder="https://"
        maxLength={2000}
        value={values.url}
        onChange={(event) => change({ url: event.target.value })}
      />
    </FormDialog>
  )
}
