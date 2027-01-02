import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FormError } from '@/features/organization/components/FormError'
import { useRemovalCheck, useRemovePackVersion } from '@/features/libraries/api/packs'
import type {
  LibraryPackListItem,
  PackContentSummary,
  RemovalCheck,
} from '@/features/libraries/types/packs'
import { contentSummaryLine } from './content-summary'

/** What uses a version, or what goes with it when nothing does. */
export function RemovalSummary({ check }: { check: RemovalCheck }) {
  const { t } = useTranslation('libraries')
  if (check.usedBy.length > 0) {
    return (
      <div className="space-y-1 text-sm" role="alert">
        <p className="font-medium text-destructive">{t('removalSummary.itCantBeRemovedInUse')}</p>
        <ul className="list-disc pl-5">
          {check.usedBy.map((use) => (
            <li key={use}>{use}</li>
          ))}
        </ul>
      </div>
    )
  }
  const contents = contentSummaryLine(check.toDelete as PackContentSummary)
  return (
    <p className="text-sm">
      {contents
        ? t('removalSummary.nothingUsesItDeletes', { contents })
        : t('removalSummary.nothingUsesIt')}
    </p>
  )
}

export function RemoveVersionDialog({
  pack,
  onClose,
}: {
  pack: LibraryPackListItem
  onClose: () => void
}) {
  const { t } = useTranslation(['libraries', 'common'])
  const check = useRemovalCheck(pack.id)
  const remove = useRemovePackVersion()
  const title = t('removeVersionDialog.remove', { name: pack.name, version: pack.version })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t('removeVersionDialog.otherVersionsOfThePackStay')}</DialogDescription>
        </DialogHeader>
        {check.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
        {check.data && <RemovalSummary check={check.data} />}
        <FormError error={remove.error ?? check.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {check.data?.usedBy.length ? t('common:close') : t('common:cancel')}
          </Button>
          {check.data?.usedBy.length === 0 && (
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() =>
                // Not mutate's callbacks: removing the last pack unmounts this.
                remove.mutateAsync(pack.id).then(
                  () => {
                    toast.success(t('removeVersionDialog.removed', { name: pack.name, version: pack.version }))
                    onClose()
                  },
                  () => {}
                )
              }
            >
              {remove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('common:remove')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
