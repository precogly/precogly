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
import { useDeleteThreat } from '../../api/threats'
import type { Threat } from '../../types/threat'

export function DeleteThreatDialog({ threat, onClose }: { threat: Threat; onClose: () => void }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const deleteThreat = useDeleteThreat()
  const keeps = [
    threat.controls.length > 0 && t('deleteThreatDialog.itsControlsStayOnTheItem'),
    threat.requirement &&
      !threat.requirement.isClosed &&
      t('deleteThreatDialog.staysOpenUntilSomeoneClosesIt', { code: threat.requirement.code }),
  ].filter(Boolean)

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('deleteThreatDialog.delete', { displayNumber: threat.displayNumber, name: threat.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('deleteThreatDialog.itGoesFromEveryPlaceIt', { keeps: keeps.join(' ') })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleteThreat.isPending}
            onClick={() =>
              deleteThreat.mutate(threat.id, {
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
