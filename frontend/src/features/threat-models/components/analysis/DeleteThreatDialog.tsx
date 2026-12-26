import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { errorMessage } from '@/lib/error-message'
import { useDeleteThreat } from '../../api/threats'
import type { Threat } from '../../types/threat'

export function DeleteThreatDialog({ threat, onClose }: { threat: Threat; onClose: () => void }) {
  const deleteThreat = useDeleteThreat()
  const keeps = [
    threat.controls.length > 0 && 'Its controls stay on the item.',
    threat.requirement &&
      !threat.requirement.isClosed &&
      `${threat.requirement.code} stays open until someone closes it.`,
  ].filter(Boolean)

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Delete {threat.displayNumber} {threat.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            It goes from every place it applies to, and its number isn&apos;t used again.{' '}
            {keeps.join(' ')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteThreat.isPending}
            onClick={() =>
              deleteThreat.mutate(threat.id, {
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
