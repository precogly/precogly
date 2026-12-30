import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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

/** Asks before a dialog closes over something that isn't saved. Render `prompt`
 *  inside the dialog's content, and close it with `requestClose`. */
export function useDiscardPrompt(hasChanges: boolean, onClose: () => void) {
  const { t } = useTranslation('organization')
  const [isAsking, setIsAsking] = useState(false)

  return {
    requestClose: () => (hasChanges ? setIsAsking(true) : onClose()),
    prompt: (
      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('discardPrompt.discardChanges')}</AlertDialogTitle>
            <AlertDialogDescription>{t('discardPrompt.notSavedYet')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('discardPrompt.keepEditing')}</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>{t('discardPrompt.discard')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
  }
}
