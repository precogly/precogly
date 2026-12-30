/**
 * Related models: link another model with a relationship type worded from this
 * model's side. The backend refuses a self link and a loop of "is superseded
 * by"; its message is shown.
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { ModelRelationType, RelatedModel, ThreatModel } from '@/features/threat-models/types/core'
import { MODEL_RELATION_TYPES, relationSentence } from './relation-utils'

interface ManageThreatModelsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every relationship this model takes part in, with type and direction. */
  relatedModels: RelatedModel[]
  availableModels: ThreatModel[]
  currentModelId: string
  /** Resolves on success; rejects with the backend's message (loop, self link). */
  onAdd: (targetModelId: number, relationType: ModelRelationType) => Promise<void>
  onRemove: (targetModelId: number, relationType: ModelRelationType) => void
  isAdding?: boolean
}

export function ManageThreatModelsModal({
  open,
  onOpenChange,
  relatedModels,
  availableModels,
  currentModelId,
  onAdd,
  onRemove,
  isAdding = false,
}: ManageThreatModelsModalProps) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [relationType, setModelRelationType] = useState<ModelRelationType>('related-to')
  const [targetModelId, setTargetModelId] = useState<string>('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const choosableModels = availableModels.filter((model) => String(model.id) !== currentModelId)

  const handleAdd = async () => {
    if (!targetModelId) return
    setErrorMessage(null)
    try {
      await onAdd(Number(targetModelId), relationType)
      setTargetModelId('')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t('manageThreatModelsModal.couldNotLinkTheModel'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('manageThreatModelsModal.relatedModels')}</DialogTitle>
          <DialogDescription>{t('manageThreatModelsModal.linkThisModelToOthersAnd')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div>
            <h4 className="text-sm font-medium mb-2">{t('manageThreatModelsModal.relationships')}</h4>
            <ScrollArea className="h-[160px] border rounded-md">
              <div className="p-2 space-y-1">
                {relatedModels.length > 0 ? (
                  relatedModels.map((relationship) => (
                    <div
                      key={relationship.id}
                      className="flex items-center justify-between gap-2 p-2 hover:bg-muted rounded"
                      data-testid="related-model-row"
                    >
                      <div className="flex items-center gap-2 min-w-0 text-sm">
                        {relationship.direction === 'outgoing' ? (
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        ) : (
                          <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                        <span className="truncate">{relationSentence(relationship)}</span>
                      </div>
                      {relationship.direction === 'outgoing' ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => onRemove(relationship.model.id, relationship.relationType)}
                          aria-label={t('manageThreatModelsModal.removeLinkTo', { name: relationship.model.name })}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground shrink-0">{t('manageThreatModelsModal.setOnTheOtherModel')}</span>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="p-4 text-center text-sm text-muted-foreground">{t('manageThreatModelsModal.noRelatedModels')}</div>
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-medium">{t('manageThreatModelsModal.addARelationship')}</h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs" htmlFor="relation-type">
                  {t('manageThreatModelsModal.relationship')}
                </Label>
                <Select value={relationType} onValueChange={(value) => setModelRelationType(value as ModelRelationType)}>
                  <SelectTrigger id="relation-type" className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODEL_RELATION_TYPES.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {t('manageThreatModelsModal.thisModel', { label: option.label })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs" htmlFor="relation-target">
                  {t('manageThreatModelsModal.model')}
                </Label>
                <Select value={targetModelId} onValueChange={setTargetModelId}>
                  <SelectTrigger id="relation-target" className="h-8 text-sm">
                    <SelectValue placeholder={t('manageThreatModelsModal.chooseAModel')} />
                  </SelectTrigger>
                  <SelectContent>
                    {choosableModels.length === 0 ? (
                      <div className="px-2 py-1.5 text-xs text-muted-foreground">{t('manageThreatModelsModal.noOtherModels')}</div>
                    ) : (
                      choosableModels.map((model) => (
                        <SelectItem key={model.id} value={String(model.id)}>
                          {model.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {errorMessage && (
              <Alert variant="destructive">
                <AlertDescription className="text-xs">{errorMessage}</AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end">
              <Button size="sm" onClick={handleAdd} disabled={!targetModelId || isAdding} className="gap-1">
                {isAdding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                {t('common:add')}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
