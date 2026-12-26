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
  /** Set to compare one framework's requirements instead of the pack's entries. */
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
  const before = usePackPreview(from.packId)
  const after = usePackPreview(to.packId)
  const isFramework = from.frameworkName !== undefined

  const changes =
    before.data && after.data
      ? isFramework
        ? {
            Requirements: requirementChanges(before.data, after.data, {
              before: from.frameworkName ?? '',
              after: to.frameworkName ?? '',
            }),
          }
        : (() => {
            const { components, threats, countermeasures } = packChanges(before.data, after.data)
            return {
              Components: components,
              Threats: threats,
              Countermeasures: countermeasures,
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
              ? 'Requirements with the same section and text keep their control links, opt-outs and test results. Changed ones are listed for you to decide again.'
              : 'This changes what is suggested from now on. Threats and controls already there stay as they are.'}
          </DialogDescription>
        </DialogHeader>
        {changes ? (
          Object.values(changes).some(hasChanges) ? (
            Object.entries(changes).map(([name, found]) => (
              <VersionChangeList key={name} title={name} changes={found} />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No {isFramework ? 'requirement' : 'entry'} is added, changed or removed.
            </p>
          )
        ) : (
          !before.error && !after.error && <Loader2 className="h-5 w-5 animate-spin" />
        )}
        <FormError error={error ?? before.error ?? after.error} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={!changes || isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Switch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
