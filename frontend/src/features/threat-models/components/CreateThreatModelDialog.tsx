import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MultiSelectCombobox } from '@/components/ui/multi-select-combobox'
import { DEFAULT_METHODOLOGIES, METHODOLOGIES } from '@/types/domain'
import { errorMessage } from '@/lib/error-message'
import { useCreateThreatModel } from '@/features/threat-models/api/threat-models'

interface CreateThreatModelDialogProps {
  portfolioItemId: number
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CreateThreatModelDialog({ portfolioItemId, open, onOpenChange }: CreateThreatModelDialogProps) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [name, setName] = useState('')
  const [methodologies, setMethodologies] = useState<string[]>(DEFAULT_METHODOLOGIES)
  const navigate = useNavigate()
  const createMutation = useCreateThreatModel()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return

    createMutation.mutate(
      {
        name: name.trim(),
        portfolioItem: portfolioItemId,
        methodologies: methodologies.length > 0 ? methodologies : DEFAULT_METHODOLOGIES,
      },
      {
        onSuccess: (threatModel) => {
          setName('')
          setMethodologies(DEFAULT_METHODOLOGIES)
          onOpenChange(false)
          navigate(`/threat-models/${threatModel.id}`)
        },
        onError: (error) => toast.error(errorMessage(error)),
      }
    )
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setName('')
      setMethodologies(DEFAULT_METHODOLOGIES)
    }
    onOpenChange(isOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('createThreatModelDialog.newThreatModel')}</DialogTitle>
          <DialogDescription>
            {t('createThreatModelDialog.giveYourThreatModelAName')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="threat-model-name">{t('common:name')}</Label>
            <Input
              id="threat-model-name"
              placeholder={t('createThreatModelDialog.eGPaymentProcessingSystem')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label>{t('createThreatModelDialog.methodologies')}</Label>
            <MultiSelectCombobox
              options={METHODOLOGIES}
              selected={methodologies}
              onChange={setMethodologies}
              placeholder={t('createThreatModelDialog.chooseMethodologies')}
              searchPlaceholder={t('createThreatModelDialog.searchOrTypeACustomName')}
              allowCustom
            />
            <p className="text-xs text-muted-foreground">{t('createThreatModelDialog.strideIsTheDefaultCustomNames')}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
            >
              {t('common:cancel')}
            </Button>
            <Button
              type="submit"
              disabled={!name.trim() || createMutation.isPending}
            >
              {createMutation.isPending ? t('createThreatModelDialog.creating') : t('common:create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
