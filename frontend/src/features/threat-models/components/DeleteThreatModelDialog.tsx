/**
 * Deletes a threat model. One with a signed version only an Admin can delete, by
 * typing its name. Everyone can retire it instead, which the dialog does itself.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ChoiceField } from '@/features/organization/components/ChoiceField'
import { FormError } from '@/features/organization/components/FormError'
import { TextField } from '@/features/organization/components/TextField'
import { ListState } from '@/features/organization/components/ListState'
import {
  useDeletePreview,
  useRetireThreatModel,
  type DeletePreviewResponse,
  type LeftRequirement,
} from '@/features/threat-models/api/threat-models'
import type { ThreatModel } from '@/features/threat-models/types/core'

interface DeleteThreatModelDialogProps {
  threatModel: Pick<ThreatModel, 'id' | 'name'> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `newMain` is set when the main model of several goes. */
  onConfirm: (newMain?: number) => void
  isDeleting?: boolean
}

export function DeleteThreatModelDialog({
  threatModel,
  open,
  onOpenChange,
  onConfirm,
  isDeleting = false,
}: DeleteThreatModelDialogProps) {
  if (!open || !threatModel) return null
  return (
    <Body
      threatModel={threatModel}
      onClose={() => onOpenChange(false)}
      onConfirm={onConfirm}
      isDeleting={isDeleting}
    />
  )
}

function Body({
  threatModel,
  onClose,
  onConfirm,
  isDeleting,
}: {
  threatModel: Pick<ThreatModel, 'id' | 'name'>
  onClose: () => void
  onConfirm: (newMain?: number) => void
  isDeleting: boolean
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const { data: preview, error } = useDeletePreview(threatModel.id)
  const retire = useRetireThreatModel()
  const [newMain, setNewMain] = useState('')
  const [typedName, setTypedName] = useState('')
  const retires = preview ? !preview.canBeDeleted : false
  const hasSigned = (preview?.signedVersions ?? 0) > 0
  const asksName = hasSigned && !retires
  const needsName = asksName && typedName.trim() !== threatModel.name.trim()
  const isBusy = isDeleting || retire.isPending
  const picksMain = (preview?.newMainChoices.length ?? 0) > 1
  const chosenMain = newMain ? Number(newMain) : undefined

  const retireModel = () =>
    retire.mutate(
      { id: threatModel.id, newMain: chosenMain },
      {
        onSuccess: ({ requirementsLeftOpen }) => {
          toast.success(t('body.threatModelRetired'), { description: leftOpenText(requirementsLeftOpen) })
          onClose()
        },
      }
    )

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{retires ? t('body.retireThreatModel') : t('body.deleteThreatModel')}</DialogTitle>
          <DialogDescription>
            {retires
              ? t('body.hasASignedVersionSoOnly', { name: threatModel.name })
              : t('body.deleteThisCantBeUndone', { name: threatModel.name })}
          </DialogDescription>
        </DialogHeader>
        {!preview ? (
          <ListState error={error} />
        ) : (
          <>
            {!retires && <WhatGoes preview={preview} />}
            {picksMain && (
              <ChoiceField
                label={t('body.thisIsTheMainModelWhich')}
                value={newMain}
                placeholder={t('body.chooseAThreatModel')}
                choices={preview.newMainChoices.map((choice) => ({
                  value: String(choice.id),
                  label: choice.name,
                }))}
                onChange={setNewMain}
              />
            )}
            {asksName && (
              <TextField
                label={t('body.typeToConfirm', { name: threatModel.name })}
                value={typedName}
                onChange={(event) => setTypedName(event.target.value)}
                autoComplete="off"
              />
            )}
          </>
        )}
        <FormError error={retire.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          {asksName && (
            <Button
              variant="outline"
              disabled={(picksMain && !newMain) || isBusy}
              onClick={retireModel}
            >
              {t('body.retireInstead')}
            </Button>
          )}
          <Button
            variant="destructive"
            disabled={!preview || (picksMain && !newMain) || needsName || isBusy}
            onClick={() => (retires ? retireModel() : onConfirm(chosenMain))}
          >
            {isBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {retires ? t('body.retire') : t('common:delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WhatGoes({ preview }: { preview: DeletePreviewResponse }) {
  const { t } = useTranslation('threat-models')
  return (
    <ul className="ml-4 list-disc text-sm">
      {preview.signedVersions > 0 && (
        <li className="font-medium">
          {t('whatGoes.signedVersions', { count: preview.signedVersions })}
        </li>
      )}
      {preview.diagrams.map((name, index) => (
        <li key={index}>{t('whatGoes.diagram', { name })}</li>
      ))}
      <li>
        {t('whatGoes.componentsFlowsAndThreats', { components: preview.components, flows: preview.flows, threats: preview.threats })}
      </li>
      <li>{t('whatGoes.theControlsItUsesStayOn', { controlsThatStay: preview.controlsThatStay })}</li>
    </ul>
  )
}

function leftOpenText(requirements: LeftRequirement[]): string | undefined {
  if (requirements.length === 0) return undefined
  return i18n.t('threat-models:deleteThreatModelDialog.stillOpen', { map: requirements.map((requirement) => requirement.code).join(', ') })
}
