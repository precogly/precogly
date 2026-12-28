/**
 * Deletes a threat model. One with a signed version only an Admin can delete, by
 * typing its name. Everyone can retire it instead, which the dialog does itself.
 */

import { useState } from 'react'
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
          toast.success('Threat model retired', { description: leftOpenText(requirementsLeftOpen) })
          onClose()
        },
      }
    )

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{retires ? 'Retire threat model' : 'Delete threat model'}</DialogTitle>
          <DialogDescription>
            {retires
              ? `${threatModel.name} has a signed version, so only an Admin can delete it. Retired, it is read-only and its threats leave the figures. Its versions stay, and it can be brought back.`
              : `Delete ${threatModel.name}? This can't be undone.`}
          </DialogDescription>
        </DialogHeader>
        {!preview ? (
          <ListState error={error} />
        ) : (
          <>
            {!retires && <WhatGoes preview={preview} />}
            {picksMain && (
              <ChoiceField
                label="This is the main model. Which one becomes main?"
                value={newMain}
                placeholder="Choose a threat model"
                choices={preview.newMainChoices.map((choice) => ({
                  value: String(choice.id),
                  label: choice.name,
                }))}
                onChange={setNewMain}
              />
            )}
            {asksName && (
              <TextField
                label={`Type ${threatModel.name} to confirm`}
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
            Cancel
          </Button>
          {asksName && (
            <Button
              variant="outline"
              disabled={(picksMain && !newMain) || isBusy}
              onClick={retireModel}
            >
              Retire instead
            </Button>
          )}
          <Button
            variant="destructive"
            disabled={!preview || (picksMain && !newMain) || needsName || isBusy}
            onClick={() => (retires ? retireModel() : onConfirm(chosenMain))}
          >
            {isBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {retires ? 'Retire' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WhatGoes({ preview }: { preview: DeletePreviewResponse }) {
  return (
    <ul className="ml-4 list-disc text-sm">
      {preview.signedVersions > 0 && (
        <li className="font-medium">
          {preview.signedVersions} signed {preview.signedVersions === 1 ? 'version' : 'versions'}
        </li>
      )}
      {preview.diagrams.map((name, index) => (
        <li key={index}>Diagram {name}</li>
      ))}
      <li>
        {preview.components} components, {preview.flows} flows and {preview.threats} threats
      </li>
      <li>The {preview.controlsThatStay} controls it uses stay on the portfolio item</li>
    </ul>
  )
}

function leftOpenText(requirements: LeftRequirement[]): string | undefined {
  if (requirements.length === 0) return undefined
  return `Still open: ${requirements.map((requirement) => requirement.code).join(', ')}`
}
