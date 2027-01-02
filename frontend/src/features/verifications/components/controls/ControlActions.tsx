import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Pencil, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/error-message'
import { useChangeStatus } from '../../api/controls'
import { STOPPED_STATUSES, type Control } from '../../types/control'
import { DeleteControlsDialog } from './DeleteControlsDialog'
import { EditControlDialog } from './EditControlDialog'

export function ControlActions({
  control,
  canDelete,
  onDeleted,
}: {
  control: Control
  canDelete: boolean
  onDeleted: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null)
  const changeStatus = useChangeStatus()
  const isStopped = STOPPED_STATUSES.includes(control.status)
  // One that is out of use with its record kept has nothing left to delete.
  const offersDelete =
    canDelete && !control.waitingChange && !(isStopped && control.hasReviewedEvidence)

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>
        <Pencil className="mr-1 h-4 w-4" />
        {t('common:edit')}
      </Button>
      {isStopped && (
        <Button
          variant="outline"
          size="sm"
          disabled={changeStatus.isPending}
          onClick={() =>
            changeStatus.mutate(
              { id: control.id, status: 'proposed', reason: t('controlActions.broughtBack') },
              {
                onSuccess: () => toast.success(t('controlActions.isBackAsProposed', { displayNumber: control.displayNumber })),
                onError: (error) => toast.error(errorMessage(error)),
              }
            )
          }
        >
          <Undo2 className="mr-1 h-4 w-4" />
          {t('controlActions.bringBack')}
        </Button>
      )}
      {offersDelete && (
        <Button variant="outline" size="sm" onClick={() => setDialog('delete')}>
          <Trash2 className="mr-1 h-4 w-4" />
          {t('common:delete')}
        </Button>
      )}
      {dialog === 'edit' && <EditControlDialog control={control} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <DeleteControlsDialog
          controls={[control]}
          onDone={(done) => done.some(({ hasReviewedEvidence }) => !hasReviewedEvidence) && onDeleted()}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}
