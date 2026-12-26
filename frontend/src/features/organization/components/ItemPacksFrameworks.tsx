import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useFrameworks } from '@/features/compliance/api/compliance'
import { FRAMEWORK_KIND_LABELS, type Framework } from '@/features/compliance/types/compliance'
import {
  useItemFrameworks,
  useRemoveItemFramework,
  useSetItemFramework,
} from '@/features/libraries/api/item-packs'
import { compareVersions } from '@/features/libraries/lib/versions'
import type { ItemFramework, RequirementToDecide } from '@/features/libraries/types/packs'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ConfirmDialog } from './ConfirmDialog'
import { ItemPacksFrameworkForm } from './ItemPacksFrameworkForm'
import { ItemPacksSwitch } from './ItemPacksSwitch'
import { ListState } from './ListState'

export function ItemPacksFrameworks({ item }: { item: PortfolioItem }) {
  const rows = useItemFrameworks(item.id)
  const frameworks = useFrameworks()
  const setFramework = useSetItemFramework()
  const removeFramework = useRemoveItemFramework()
  /** 'new' for "+ Framework", a row to change which requirements it has. */
  const [editing, setEditing] = useState<ItemFramework | 'new' | null>(null)
  const [switching, setSwitching] = useState<{
    row: ItemFramework
    from: Framework
    to: Framework
  } | null>(null)
  const [removing, setRemoving] = useState<ItemFramework | null>(null)
  const [toDecide, setToDecide] = useState<RequirementToDecide[]>([])

  if (!rows.data || !frameworks.data) {
    return <ListState error={rows.error ?? frameworks.error} />
  }

  const versionsOf = (frameworkId: number) => {
    const slug = frameworks.data.find((framework) => framework.id === frameworkId)?.slug
    return frameworks.data
      .filter((framework) => framework.slug === slug)
      .sort((first, second) => compareVersions(second.packVersion, first.packVersion))
  }
  const taken = new Set(
    rows.data.flatMap((row) => versionsOf(row.framework).map((framework) => framework.slug))
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Frameworks</h3>
      {rows.data.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
      <ul className="space-y-1">
        {rows.data.map((row) => {
          const isOwn = row.portfolioItem === item.id
          const versions = versionsOf(row.framework)
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">
                {row.name} {row.version}
              </span>
              <Badge variant="outline">{FRAMEWORK_KIND_LABELS[row.kind]}</Badge>
              <span className="text-muted-foreground">
                {row.requirementCount} {row.includesAll ? 'requirements' : 'chosen'}
              </span>
              {isOwn && versions.length > 1 ? (
                <Select
                  value={String(row.framework)}
                  onValueChange={(value) => {
                    const from = versions.find((framework) => framework.id === row.framework)
                    const to = versions.find((framework) => framework.id === Number(value))
                    if (from && to) setSwitching({ row, from, to })
                  }}
                >
                  <SelectTrigger size="sm" aria-label={`Version of ${row.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {versions.map((framework) => (
                      <SelectItem key={framework.id} value={String(framework.id)}>
                        {framework.packVersion}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-muted-foreground">{row.packVersion}</span>
              )}
              {!isOwn && (
                <span className="text-muted-foreground">
                  inherited from {row.portfolioItemName}
                </span>
              )}
              {row.newerVersion && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Newer version available: {row.newerVersion.packVersion}
                </span>
              )}
              {isOwn && (
                <span className="ml-auto flex items-center">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(row)}>
                    Requirements
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${row.name}`}
                    onClick={() => setRemoving(row)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
        <Plus className="mr-1 h-4 w-4" />
        Framework
      </Button>

      {editing && (
        <ItemPacksFrameworkForm
          item={item}
          row={editing === 'new' ? undefined : editing}
          frameworks={frameworks.data.filter(
            (framework) => editing !== 'new' || !taken.has(framework.slug)
          )}
          onClose={() => setEditing(null)}
        />
      )}
      {switching && (
        <ItemPacksSwitch
          title={`Switch ${switching.row.name} to ${switching.to.packVersion}?`}
          from={{ packId: switching.from.sourcePack, frameworkName: switching.from.name }}
          to={{ packId: switching.to.sourcePack, frameworkName: switching.to.name }}
          isPending={setFramework.isPending}
          error={setFramework.error}
          // No requirements sent: a chosen subset is kept, matched by section.
          onConfirm={() =>
            setFramework.mutate(
              { portfolioItem: item.id, framework: switching.to.id },
              {
                onSuccess: (result) => {
                  toast.success(`Switched to ${switching.to.packVersion}`)
                  setToDecide(result.toDecideAgain)
                  setSwitching(null)
                },
              }
            )
          }
          onClose={() => {
            setFramework.reset()
            setSwitching(null)
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name} from ${item.name}?`}
          description="Its requirements no longer apply here or below."
          confirmLabel="Remove"
          isPending={removeFramework.isPending}
          error={removeFramework.error}
          onConfirm={() =>
            removeFramework.mutate(removing.id, { onSuccess: () => setRemoving(null) })
          }
          onClose={() => {
            removeFramework.reset()
            setRemoving(null)
          }}
        />
      )}
      {toDecide.length > 0 && (
        <ToDecideDialog requirements={toDecide} onClose={() => setToDecide([])} />
      )}
    </section>
  )
}

function ToDecideDialog({
  requirements,
  onClose,
}: {
  requirements: RequirementToDecide[]
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>To decide again</DialogTitle>
          <DialogDescription>
            These requirements changed or are gone, so their control links did not carry over.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1 text-sm">
          {requirements.map((requirement) => (
            <li key={requirement.sectionCode}>
              <span className="font-medium">{requirement.sectionCode}</span>{' '}
              {requirement.inNewVersion ? 'has new text' : 'is gone'}, was linked to{' '}
              {requirement.controls.join(', ')}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
