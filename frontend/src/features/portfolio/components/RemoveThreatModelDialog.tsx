import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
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
  useRemoveThreatModel,
  type DeletePreview,
  type ListedThreatModel,
  type RequirementLeftOpen,
} from '@/features/portfolio/api/item-threat-models'

export type RemoveAction = 'retire' | 'delete'

export function RemoveThreatModelDialog({
  itemId,
  model,
  action,
  onClose,
}: {
  itemId: number
  model: ListedThreatModel
  action: RemoveAction
  onClose: () => void
}) {
  const { data: preview, error } = useDeletePreview(model.id)
  const remove = useRemoveThreatModel()
  const [newMain, setNewMain] = useState('')
  const [typedName, setTypedName] = useState('')
  const leftOpen = remove.data?.requirementsLeftOpen

  if (leftOpen?.length) {
    return <RequirementsLeftOpen itemId={itemId} requirements={leftOpen} onClose={onClose} />
  }

  const choices = preview?.newMainChoices ?? []
  const refused = action === 'delete' && preview?.canBeDeleted === false
  const needsChoice = choices.length > 1 && !newMain
  const asksName = action === 'delete' && !refused && (preview?.signedVersions ?? 0) > 0
  const needsName = asksName && typedName.trim() !== model.name.trim()

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {action === 'retire' ? 'Retire' : 'Delete'} {model.name}
          </DialogTitle>
          <DialogDescription>
            {action === 'retire'
              ? 'It becomes read-only and its threats count nowhere. Its versions stay, and you can bring it back.'
              : 'This cannot be undone.'}
          </DialogDescription>
        </DialogHeader>
        {!preview ? (
          <ListState error={error} />
        ) : refused ? (
          <p className="text-sm">
            This threat model has a signed version, so only an Admin can delete it. Retire it
            instead.
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            {action === 'delete' && <WhatGoes preview={preview} />}
            {choices.length === 1 && <p>{choices[0].name} becomes the main model.</p>}
            {choices.length > 1 && (
              <ChoiceField
                label="New main model"
                placeholder="Pick one"
                value={newMain}
                onChange={setNewMain}
                choices={choices.map((choice) => ({
                  value: String(choice.id),
                  label: choice.name,
                }))}
              />
            )}
            {asksName && (
              <TextField
                label={`Type ${model.name} to confirm`}
                value={typedName}
                onChange={(event) => setTypedName(event.target.value)}
                autoComplete="off"
              />
            )}
          </div>
        )}
        <FormError error={remove.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {!refused && (
            <Button
              variant="destructive"
              disabled={!preview || needsChoice || needsName || remove.isPending}
              onClick={() =>
                remove.mutate(
                  { id: model.id, action, newMain: newMain ? Number(newMain) : undefined },
                  {
                    onSuccess: ({ requirementsLeftOpen }) => {
                      if (!requirementsLeftOpen?.length) onClose()
                    },
                  }
                )
              }
            >
              {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {action === 'retire' ? 'Retire' : 'Delete'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WhatGoes({ preview }: { preview: DeletePreview }) {
  const count = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`
  return (
    <div className="space-y-1">
      <p>
        {preview.signedVersions > 0 && (
          <strong>Deletes {count(preview.signedVersions, 'signed version')}. </strong>
        )}
        Deletes {count(preview.threats, 'threat')}, {count(preview.components, 'component')},{' '}
        {count(preview.flows, 'flow')} and {count(preview.diagrams.length, 'diagram')}.
      </p>
      {preview.controlsThatStay > 0 && (
        <p>{count(preview.controlsThatStay, 'control')} linked to its threats will stay.</p>
      )}
    </div>
  )
}

function RequirementsLeftOpen({
  itemId,
  requirements,
  onClose,
}: {
  itemId: number
  requirements: RequirementLeftOpen[]
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>These requirements stay open</DialogTitle>
          <DialogDescription>
            Close each one that is no longer needed, on its own page.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          {requirements.map((requirement) => (
            <li key={requirement.id}>
              <Link
                to={`/items/${itemId}/requirements/${requirement.id}`}
                className="font-medium underline"
              >
                {requirement.code} {requirement.name}
              </Link>
              <p className="text-muted-foreground">
                Suggested reason: {requirement.suggestedReason}
              </p>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
