import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { VersionChangeList } from '@/features/libraries/components/VersionChangeList'
import { usePackPreview } from '@/features/libraries/api/packs'
import {
  hasChanges,
  packChanges,
  requirementChanges,
} from '@/features/libraries/lib/version-changes'
import { FormError } from './FormError'

interface Side {
  packId: number
  /** Set to compare one requirement set instead of the pack's entries. */
  frameworkName?: string
}

/** What another version changes, shown before an item is switched to it. */
export function ItemPacksSwitch({
  title,
  from,
  to,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  title: string
  from: Side
  to: Side
  isPending: boolean
  error: unknown
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const before = usePackPreview(from.packId)
  const after = usePackPreview(to.packId)
  const isFramework = from.frameworkName !== undefined

  const changes =
    before.data && after.data
      ? isFramework
        ? {
            [t('itemPacksSwitch.requirements')]: requirementChanges(before.data, after.data, {
              before: from.frameworkName ?? '',
              after: to.frameworkName ?? '',
            }),
          }
        : (() => {
            const { components, threats, countermeasures } = packChanges(before.data, after.data)
            return {
              [t('itemPacksSwitch.components')]: components,
              [t('itemPacksSwitch.threats')]: threats,
              [t('itemPacksSwitch.countermeasures')]: countermeasures,
            }
          })()
      : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {isFramework
              ? t('itemPacksSwitch.requirementsWithTheSameSectionAnd')
              : t('itemPacksSwitch.thisChangesWhatIsSuggestedFrom')}
          </DialogDescription>
        </DialogHeader>
        {changes ? (
          Object.values(changes).some(hasChanges) ? (
            Object.entries(changes).map(([name, found]) => (
              <VersionChangeList key={name} title={name} changes={found} />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              {isFramework
                ? t('switchPreview.noRequirementChanges')
                : t('switchPreview.noEntryChanges')}
            </p>
          )
        ) : (
          !before.error && !after.error && <Loader2 className="h-5 w-5 animate-spin" />
        )}
        <FormError error={error ?? before.error ?? after.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button onClick={onConfirm} disabled={!changes || isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('itemPacksSwitch.switch')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
