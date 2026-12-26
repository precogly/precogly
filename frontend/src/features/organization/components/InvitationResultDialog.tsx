import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { LinkField } from './LinkField'

export interface InvitationResult {
  title: string
  message: string
  link: string
}

export function InvitationResultDialog({
  result,
  onClose,
}: {
  result: InvitationResult
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{result.title}</DialogTitle>
          <DialogDescription>{result.message}</DialogDescription>
        </DialogHeader>
        <LinkField label="Invitation link" link={result.link} />
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
