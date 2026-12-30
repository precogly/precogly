import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { announceChange } from '../../api/approvals'
import { useEditControl } from '../../api/controls'
import type { Control } from '../../types/control'
import { ControlFields } from './ControlFields'
import { losesProofText, losesProof } from './control-status'
import { controlInput, formValues, usedByText } from './control-form'

export function EditControlDialog({
  control,
  openedFromThreat,
  onClose,
}: {
  control: Control
  openedFromThreat?: number
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [values, setValues] = useState(() => formValues(control))
  const editControl = useEditControl()
  const usedBy = usedByText(control.mitigates, openedFromThreat)

  return (
    <FormDialog
      title={t('editControlDialog.edit', { displayNumber: control.displayNumber })}
      description={
        usedBy &&
        (openedFromThreat
          ? t('editControlDialog.alsoUsedBy', { usedBy })
          : t('editControlDialog.usedBy', { usedBy }))
      }
      submitLabel={t('common:save')}
      isPending={editControl.isPending}
      canSubmit={values.name.trim() !== ''}
      error={editControl.error}
      className="sm:max-w-[600px]"
      onSubmit={() =>
        editControl.mutate(
          {
            id: control.id,
            fields: controlInput(values),
            status: values.status === control.status ? undefined : values.status,
          },
          {
            onSuccess: (response) => {
              announceChange(response, t('editControlDialog.controlSaved'))
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <ControlFields
        values={values}
        portfolioItemId={control.portfolioItem}
        currentOwner={control.ownerPerson}
        onChange={(changes) => setValues((current) => ({ ...current, ...changes }))}
      />
      {losesProof(control, values.status) && (
        <p className="text-sm text-amber-600 dark:text-amber-400">{losesProofText()}</p>
      )}
    </FormDialog>
  )
}
