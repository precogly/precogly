import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { FormError } from './FormError'
import { useDiscardPrompt } from './use-discard-prompt'

export function FormDialog({
  title,
  description,
  submitLabel,
  isPending,
  canSubmit = true,
  error,
  className,
  destructive = false,
  copyPath,
  extra,
  values,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  description?: string
  submitLabel: string
  isPending: boolean
  canSubmit?: boolean
  error: unknown
  className?: string
  destructive?: boolean
  /** The link of the record the form is about. */
  copyPath?: string
  /** Shown under the fields. It is outside the form, so what is changed in it
   *  saves on its own. */
  extra?: ReactNode
  /** What the person can change. Closing asks first when it is no longer what
   *  the dialog opened with. */
  values?: unknown
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation(['organization', 'common'])
  const formId = useId()
  const [openedWith] = useState(() => JSON.stringify(values))
  const { requestClose, prompt } = useDiscardPrompt(JSON.stringify(values) !== openedWith, onClose)
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent
        className={cn('flex flex-col', className)}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
          {copyPath && (
            <div>
              <CopyLinkButton path={copyPath} />
            </div>
          )}
        </DialogHeader>
        {/* Only this part scrolls: the title and the buttons stay in view. */}
        <div className="-mx-6 -my-1 min-h-0 space-y-4 overflow-y-auto px-6 py-1">
          <form id={formId} onSubmit={handleSubmit} className="space-y-4">
            {children}
          </form>
          {extra}
        </div>
        <FormError error={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={extra ? requestClose : onClose}>
            {/* Cancel would sound as if it undid what is saved already. */}
            {extra ? t('common:close') : t('common:cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={destructive ? 'destructive' : 'default'}
            disabled={isPending || !canSubmit}
          >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {submitLabel}
          </Button>
        </DialogFooter>
        {prompt}
      </DialogContent>
    </Dialog>
  )
}
