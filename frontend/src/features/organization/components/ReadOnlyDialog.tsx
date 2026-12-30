import type { ReactNode } from 'react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** What `FormDialog` shows to someone who can't change it. */
export function ReadOnlyDialog({
  title,
  description,
  copyPath,
  className,
  onClose,
  children,
}: {
  title: string
  description?: string
  copyPath?: string
  className?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={className} {...(description ? {} : { 'aria-describedby': undefined })}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
          {copyPath && (
            <div>
              <CopyLinkButton path={copyPath} />
            </div>
          )}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
