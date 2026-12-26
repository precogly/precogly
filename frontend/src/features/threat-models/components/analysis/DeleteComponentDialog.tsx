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
import { useDeleteComponent } from '../../api/components'
import { showDeleteWarnings } from '../../api/delete-warnings'

export function DeleteComponentDialog({
  component,
  onClose,
}: {
  component: { id: number; name: string }
  onClose: () => void
}) {
  const deleteComponent = useDeleteComponent()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {component.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            A threat that applies only here goes with it. One that applies to other places too keeps
            those.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteComponent.isPending}
            onClick={() =>
              deleteComponent.mutate(component.id, {
                onSuccess: showDeleteWarnings,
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
