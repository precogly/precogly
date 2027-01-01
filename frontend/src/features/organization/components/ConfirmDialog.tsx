import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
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
import { FormError } from './FormError'
import { TextField } from './TextField'

/** Stays open while the server works, so a refusal can be read. */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  nameToType,
  children,
  canConfirm = true,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  confirmLabel: string
  /** For what can't be undone and takes a lot with it: the name to type first. */
  nameToType?: string
  children?: ReactNode
  canConfirm?: boolean
  isPending: boolean
  error: unknown
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const [typedName, setTypedName] = useState('')
  const isNamed = !nameToType || typedName.trim() === nameToType.trim()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        {nameToType && (
          <TextField
            label={t('confirmDialog.typeToConfirm', { nameToType })}
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            autoComplete="off"
          />
        )}
        <FormError error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={isPending || !isNamed || !canConfirm}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
