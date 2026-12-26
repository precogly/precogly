import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  useItemPacks,
  useRemoveItemPack,
  useSetItemPack,
} from '@/features/libraries/api/item-packs'
import { usePacks } from '@/features/libraries/api/packs'
import { groupByPack, type PackGroup } from '@/features/libraries/lib/versions'
import type { ItemPack, LibraryPackListItem } from '@/features/libraries/types/packs'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ChoiceField } from './ChoiceField'
import { ConfirmDialog } from './ConfirmDialog'
import { FormDialog } from './FormDialog'
import { ItemPacksSwitch } from './ItemPacksSwitch'
import { ListState } from './ListState'

export function ItemPacksList({ item }: { item: PortfolioItem }) {
  const rows = useItemPacks(item.id)
  const packs = usePacks()
  const setPack = useSetItemPack()
  const removePack = useRemoveItemPack()
  const [adding, setAdding] = useState(false)
  const [switching, setSwitching] = useState<{ row: ItemPack; to: LibraryPackListItem } | null>(
    null
  )
  const [removing, setRemoving] = useState<ItemPack | null>(null)

  if (!rows.data || !packs.data) return <ListState error={rows.error ?? packs.error} />

  const groups = groupByPack(packs.data)
  const versionsOf = (slug: string) => groups.find((group) => group.slug === slug)?.versions ?? []
  const addable = groups.filter(
    (group) =>
      !rows.data.some((row) => row.slug === group.slug) &&
      // Entries added by hand are for the whole organization.
      (item.parent === null || group.versions[0].source !== 'by-hand')
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Library packs</h3>
      {rows.data.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
      <ul className="space-y-1">
        {rows.data.map((row) => {
          const isOwn = row.portfolioItem === item.id
          const versions = versionsOf(row.slug)
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{row.name}</span>
              {isOwn && versions.length > 1 ? (
                <Select
                  value={String(row.libraryPack)}
                  onValueChange={(value) => {
                    const to = versions.find((pack) => pack.id === Number(value))
                    if (to) setSwitching({ row, to })
                  }}
                >
                  <SelectTrigger size="sm" aria-label={`Version of ${row.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {versions.map((pack) => (
                      <SelectItem key={pack.id} value={String(pack.id)}>
                        {pack.version}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-muted-foreground">{row.version}</span>
              )}
              {!isOwn && (
                <span className="text-muted-foreground">
                  inherited from {row.portfolioItemName}
                </span>
              )}
              {row.newerVersion && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Newer version available: {row.newerVersion.version}
                </span>
              )}
              {isOwn && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto"
                  aria-label={`Remove ${row.name}`}
                  onClick={() => setRemoving(row)}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <Button variant="outline" size="sm" disabled={addable.length === 0} onClick={() => setAdding(true)}>
        <Plus className="mr-1 h-4 w-4" />
        Pack
      </Button>
      {packs.data.length === 0 && (
        <p className="text-xs text-muted-foreground">Import packs on the Libraries page first.</p>
      )}

      {adding && (
        <AddPackDialog
          item={item}
          groups={addable}
          setPack={setPack}
          onClose={() => {
            setPack.reset()
            setAdding(false)
          }}
        />
      )}
      {switching && (
        <ItemPacksSwitch
          title={`Switch ${switching.row.name} to ${switching.to.version}?`}
          from={{ packId: switching.row.libraryPack }}
          to={{ packId: switching.to.id }}
          isPending={setPack.isPending}
          error={setPack.error}
          onConfirm={() =>
            setPack.mutate(
              { portfolioItem: item.id, libraryPack: switching.to.id },
              {
                onSuccess: () => {
                  toast.success(`Switched to ${switching.to.version}`)
                  setSwitching(null)
                },
              }
            )
          }
          onClose={() => {
            setPack.reset()
            setSwitching(null)
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name} from ${item.name}?`}
          description="It is no longer suggested here. Threats and controls that are already there stay."
          confirmLabel="Remove"
          isPending={removePack.isPending}
          error={removePack.error}
          onConfirm={() => removePack.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
          onClose={() => {
            removePack.reset()
            setRemoving(null)
          }}
        />
      )}
    </section>
  )
}

function AddPackDialog({
  item,
  groups,
  setPack,
  onClose,
}: {
  item: PortfolioItem
  groups: PackGroup[]
  setPack: ReturnType<typeof useSetItemPack>
  onClose: () => void
}) {
  const [slug, setSlug] = useState('')
  const [versionId, setVersionId] = useState<number | null>(null)
  const versions = groups.find((group) => group.slug === slug)?.versions ?? []
  const libraryPack = versionId ?? versions[0]?.id

  return (
    <FormDialog
      title={`Add a pack to ${item.name}`}
      submitLabel="Add pack"
      isPending={setPack.isPending}
      canSubmit={libraryPack !== undefined}
      error={setPack.error}
      onSubmit={() =>
        setPack.mutate({ portfolioItem: item.id, libraryPack }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <ChoiceField
        label="Pack"
        value={slug}
        placeholder="Choose a pack"
        choices={groups.map((group) => ({ value: group.slug, label: group.name }))}
        onChange={(value) => {
          setSlug(value)
          setVersionId(null)
        }}
      />
      {versions.length > 1 && (
        <ChoiceField
          label="Version"
          value={String(libraryPack)}
          choices={versions.map((pack) => ({ value: String(pack.id), label: pack.version }))}
          onChange={(value) => setVersionId(Number(value))}
        />
      )}
    </FormDialog>
  )
}
