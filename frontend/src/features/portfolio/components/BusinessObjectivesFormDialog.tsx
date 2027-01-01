import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { OwnerField } from '@/components/shared/OwnerField'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { ChoiceField, NONE } from '@/features/organization/components/ChoiceField'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { TextField } from '@/features/organization/components/TextField'
import {
  OBJECTIVE_CRITICALITY_LABELS,
  useSaveObjective,
  type BusinessObjective,
  type ObjectiveCriticality,
} from '@/features/portfolio/api/business-objectives'

export function BusinessObjectivesFormDialog({
  itemId,
  objective,
  nextOrder,
  onClose,
}: {
  itemId: number
  /** Without it: a new objective. */
  objective?: BusinessObjective
  nextOrder: number
  onClose: () => void
}) {
  const { t } = useTranslation(['portfolio', 'common'])
  const [form, setForm] = useState({
    name: objective?.name ?? '',
    description: objective?.description ?? '',
    criticality: objective?.criticality ?? ('' as ObjectiveCriticality | ''),
    owner: objective?.owner ?? null,
    ownerName: objective?.ownerName ?? '',
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const save = useSaveObjective()

  return (
    <FormDialog
      values={form}
      title={objective ? t('businessObjectivesFormDialog.editObjective') : t('businessObjectivesFormDialog.newObjective')}
      submitLabel={objective ? t('common:save') : t('businessObjectivesFormDialog.addObjective')}
      isPending={save.isPending}
      canSubmit={!!form.name.trim()}
      error={save.error}
      onSubmit={() =>
        save.mutate(
          {
            id: objective?.id,
            data: objective
              ? form
              : { ...form, portfolioItem: itemId, displayOrder: nextOrder },
          },
          { onSuccess: onClose }
        )
      }
      onClose={onClose}
    >
      <TextField
        label={t('businessObjectivesFormDialog.name')}
        value={form.name}
        maxLength={255}
        onChange={(event) => change({ name: event.target.value })}
      />
      <div className="space-y-2">
        <Label htmlFor="objective-description">{t('common:description')}</Label>
        <Textarea
          id="objective-description"
          value={form.description}
          onChange={(event) => change({ description: event.target.value })}
        />
      </div>
      <ChoiceField
        label={t('businessObjectivesFormDialog.criticality')}
        value={form.criticality || NONE}
        choices={[
          { value: NONE, label: t('businessObjectivesFormDialog.notSet') },
          ...Object.entries(OBJECTIVE_CRITICALITY_LABELS).map(([value, label]) => ({
            value,
            label,
          })),
        ]}
        onChange={(criticality) =>
          change({
            criticality: criticality === NONE ? '' : (criticality as ObjectiveCriticality),
          })
        }
      />
      <div className="space-y-2">
        <Label htmlFor="objective-owner">{t('common:owner')}</Label>
        <OwnerField
          id="objective-owner"
          portfolioItemId={itemId}
          value={form}
          currentPerson={objective?.ownerPerson}
          onChange={(owner) => change(owner)}
        />
      </div>
    </FormDialog>
  )
}
