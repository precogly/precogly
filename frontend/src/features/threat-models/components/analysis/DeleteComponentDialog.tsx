import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation(['threat-models', 'common'])
  const deleteComponent = useDeleteComponent()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('deleteComponentDialog.delete', { name: component.name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('deleteComponentDialog.aThreatThatAppliesOnlyHere')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteComponent.isPending}
            onClick={() =>
              deleteComponent.mutate(component.id, {
                onSuccess: showDeleteWarnings,
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {t('common:delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
