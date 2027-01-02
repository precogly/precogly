import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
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
  { value: 'same-as', get label() { return i18n.t('references:relations.sameAs') }, get note() { return i18n.t('references:relations.sameAsNote') } },
  { value: 'related', get label() { return i18n.t('references:relations.related') }, get note() { return i18n.t('references:relations.relatedNote') } },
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
  const { t } = useTranslation(['references', 'common'])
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
      values={values}
      title={reference ? t('referenceFormDialog.editExternalReference') : t('referenceFormDialog.addExternalReference')}
      description={t('referenceFormDialog.aRecordInAnotherToolSuch')}
      submitLabel={reference ? t('common:save') : t('common:add')}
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
        label={t('referenceFormDialog.relation')}
        value={values.relation}
        choices={RELATIONS}
        onChange={(relation) => change({ relation: relation as ReferenceRelation })}
      />
      <TextField
        label={t('referenceFormDialog.source')}
        placeholder="jira-acme"
        maxLength={100}
        hint={t('referenceFormDialog.aShortNameForTheOther')}
        value={values.source}
        onChange={(event) => change({ source: event.target.value })}
      />
      <TextField
        label={t('referenceFormDialog.id')}
        placeholder={t('referenceFormDialog.sec12')}
        maxLength={500}
        hint={
          values.relation === 'related' ? t('referenceFormDialog.notNeededWhenYouOnlyHave') : undefined
        }
        value={values.externalId}
        onChange={(event) => change({ externalId: event.target.value })}
      />
      <TextField
        label={t('referenceFormDialog.link')}
        type="url"
        placeholder="https://"
        maxLength={2000}
        value={values.url}
        onChange={(event) => change({ url: event.target.value })}
      />
    </FormDialog>
  )
}
