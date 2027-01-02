import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation(['portfolio', 'common'])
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
            {action === 'retire' ? t('removeThreatModelDialog.retire') : t('common:delete')} {model.name}
          </DialogTitle>
          <DialogDescription>
            {action === 'retire'
              ? t('removeThreatModelDialog.itBecomesReadOnlyAndIts')
              : t('removeThreatModelDialog.thisCannotBeUndone')}
          </DialogDescription>
        </DialogHeader>
        {!preview ? (
          <ListState error={error} />
        ) : refused ? (
          <p className="text-sm">
            {t('removeThreatModelDialog.thisThreatModelHasASigned')}
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            {action === 'delete' && <WhatGoes preview={preview} />}
            {choices.length === 1 && <p>{t('removeThreatModelDialog.becomesTheMainModel', { name: choices[0].name })}</p>}
            {choices.length > 1 && (
              <ChoiceField
                label={t('removeThreatModelDialog.newMainModel')}
                placeholder={t('removeThreatModelDialog.pickOne')}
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
                label={t('removeThreatModelDialog.typeToConfirm', { name: model.name })}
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
            {t('common:cancel')}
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
              {action === 'retire' ? t('removeThreatModelDialog.retire') : t('common:delete')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function WhatGoes({ preview }: { preview: DeletePreview }) {
  const { t } = useTranslation('portfolio')
  return (
    <div className="space-y-1">
      <p>
        {preview.signedVersions > 0 && (
          <strong>
            {t('whatGoes.deletesSignedVersions', { count: preview.signedVersions })}{' '}
          </strong>
        )}
        {t('whatGoes.deletes', {
          threats: t('whatGoes.threats', { count: preview.threats }),
          components: t('whatGoes.components', { count: preview.components }),
          flows: t('whatGoes.flows', { count: preview.flows }),
          diagrams: t('whatGoes.diagrams', { count: preview.diagrams.length }),
        })}
      </p>
      {preview.controlsThatStay > 0 && (
        <p>{t('whatGoes.linkedControlsStay', { count: preview.controlsThatStay })}</p>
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
  const { t } = useTranslation(['portfolio', 'common'])
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('requirementsLeftOpen.theseRequirementsStayOpen')}</DialogTitle>
          <DialogDescription>
            {t('requirementsLeftOpen.closeEachOneThatIsNo')}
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
                {t('requirementsLeftOpen.suggestedReason', { suggestedReason: requirement.suggestedReason })}
              </p>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>{t('common:done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
