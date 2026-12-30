/** Name, description and methodologies. */

import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MultiSelectCombobox } from '@/components/ui/multi-select-combobox'
import { Textarea } from '@/components/ui/textarea'
import { FormError } from '@/features/organization/components/FormError'
import { useUpdateThreatModel } from '@/features/threat-models/api/threat-models'
import { DEFAULT_METHODOLOGIES, METHODOLOGIES } from '@/types/domain'
import type { ThreatModel } from '@/features/threat-models/types/core'

export function ModelBasicsForm({ threatModel, canEdit }: { threatModel: ThreatModel; canEdit: boolean }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [name, setName] = useState(threatModel.name)
  const [description, setDescription] = useState(threatModel.description ?? '')
  const [methodologies, setMethodologies] = useState(threatModel.methodologies ?? DEFAULT_METHODOLOGIES)
  const update = useUpdateThreatModel()
  const id = useId()

  const options = useMemo(() => {
    const known = METHODOLOGIES.map((option) => ({ value: option.value, label: option.label }))
    const custom = methodologies
      .filter((value) => !METHODOLOGIES.some((option) => option.value === value))
      .map((value) => ({ value, label: value }))
    return [...known, ...custom]
  }, [methodologies])

  if (!canEdit) {
    return (
      <div className="space-y-2 text-sm">
        <p className="whitespace-pre-line">{threatModel.description || t('modelBasicsForm.noDescription')}</p>
        <p className="text-muted-foreground">
          {t('modelBasicsForm.methodologies', { methodologies: (threatModel.methodologies ?? DEFAULT_METHODOLOGIES).join(', ') })}
        </p>
      </div>
    )
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        update.mutate(
          { id: threatModel.id, data: { name: name.trim(), description, methodologies } },
          { onSuccess: () => toast.success(t('modelBasicsForm.saved')) }
        )
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={`${id}-name`}>{t('common:name')}</Label>
        <Input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-description`}>{t('modelBasicsForm.whatTheSystemIs')}</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
        />
      </div>
      <div className="space-y-1">
        <Label>{t('modelBasicsForm.methodologiesLabel')}</Label>
        <MultiSelectCombobox
          options={options}
          selected={methodologies}
          onChange={setMethodologies}
          placeholder={t('modelBasicsForm.chooseMethodologies')}
          searchPlaceholder={t('modelBasicsForm.searchOrTypeACustomName')}
          allowCustom
        />
      </div>
      <FormError error={update.error} />
      <Button type="submit" size="sm" disabled={!name.trim() || update.isPending}>
        {t('common:save')}
      </Button>
    </form>
  )
}
