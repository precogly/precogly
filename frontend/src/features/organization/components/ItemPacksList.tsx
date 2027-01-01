import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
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
  useSetItemPack,
} from '@/features/libraries/api/item-packs'
import { usePacks } from '@/features/libraries/api/packs'
import { groupByPack, type PackGroup } from '@/features/libraries/lib/versions'
import type { ItemPack, LibraryPackListItem } from '@/features/libraries/types/packs'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ChoiceField } from './ChoiceField'
import { FormDialog } from './FormDialog'
import { ItemPacksRemove } from './ItemPacksRemove'
import { ItemPacksSwitch } from './ItemPacksSwitch'
import { ListState } from './ListState'

const LISTS = {
  components: { get heading() { return i18n.t('organization:lists.componentsHeading') }, get noun() { return i18n.t('organization:lists.componentsNoun') } },
  taxonomy: { get heading() { return i18n.t('organization:lists.taxonomyHeading') }, get noun() { return i18n.t('organization:lists.taxonomyNoun') } },
}

/** The component packs, or the taxonomies, that apply to an item. */
export function ItemPacksList({
  item,
  packType,
}: {
  item: PortfolioItem
  packType: keyof typeof LISTS
}) {
  const { t } = useTranslation('organization')
  const { heading, noun } = LISTS[packType]
  const allRows = useItemPacks(item.id)
  const packs = usePacks()
  const setPack = useSetItemPack()
  const [adding, setAdding] = useState(false)
  const [switching, setSwitching] = useState<{ row: ItemPack; to: LibraryPackListItem } | null>(
    null
  )
  const [removing, setRemoving] = useState<ItemPack | null>(null)

  if (!allRows.data || !packs.data) return <ListState error={allRows.error ?? packs.error} />

  const rows = allRows.data.filter((row) => row.packType === packType)
  const groups = groupByPack(packs.data.filter((pack) => pack.packType === packType))
  const versionsOf = (slug: string) => groups.find((group) => group.slug === slug)?.versions ?? []
  const addable = groups.filter(
    (group) =>
      !rows.some((row) => row.slug === group.slug) &&
      // Entries added by hand are for the whole organization.
      (item.parent === null || group.versions[0].source !== 'by-hand')
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{heading}</h3>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{t('itemPacksList.none')}</p>}
      <ul className="space-y-1">
        {rows.map((row) => {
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
                  <SelectTrigger size="sm" aria-label={t('itemPacksList.versionOf', { name: row.name })}>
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
                  {t('itemPacksList.inheritedFrom', { portfolioItemName: row.portfolioItemName })}
                </span>
              )}
              {row.newerVersion && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  {t('itemPacksList.newerVersionAvailable', { version: row.newerVersion.version })}
                </span>
              )}
              {isOwn && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto"
                  aria-label={t('itemPacksList.remove', { name: row.name })}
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
        {t('itemPacksList.add', { noun })}
      </Button>
      {groups.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('itemPacksList.importOneOnTheLibrariesPage')}</p>
      )}

      {adding && (
        <AddPackDialog
          item={item}
          noun={noun}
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
          title={t('itemPacksList.switchTo', { name: switching.row.name, version: switching.to.version })}
          from={{ packId: switching.row.libraryPack }}
          to={{ packId: switching.to.id }}
          isPending={setPack.isPending}
          error={setPack.error}
          onConfirm={() =>
            setPack.mutate(
              { portfolioItem: item.id, libraryPack: switching.to.id },
              {
                onSuccess: () => {
                  toast.success(t('itemPacksList.switchedTo', { version: switching.to.version }))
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
        <ItemPacksRemove
          kind={packType}
          row={removing}
          itemName={item.name}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  )
}

function AddPackDialog({
  item,
  noun,
  groups,
  setPack,
  onClose,
}: {
  item: PortfolioItem
  noun: string
  groups: PackGroup[]
  setPack: ReturnType<typeof useSetItemPack>
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const [slug, setSlug] = useState('')
  const [versionId, setVersionId] = useState<number | null>(null)
  const versions = groups.find((group) => group.slug === slug)?.versions ?? []
  const libraryPack = versionId ?? versions[0]?.id

  return (
    <FormDialog
      values={{ slug, versionId }}
      title={t('addPackDialog.addATo', { noun, name: item.name })}
      submitLabel={t('common:add')}
      isPending={setPack.isPending}
      canSubmit={libraryPack !== undefined}
      error={setPack.error}
      onSubmit={() =>
        setPack.mutate({ portfolioItem: item.id, libraryPack }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <ChoiceField
        label={noun[0].toUpperCase() + noun.slice(1)}
        value={slug}
        placeholder={t('addPackDialog.chooseOne')}
        choices={groups.map((group) => ({ value: group.slug, label: group.name }))}
        onChange={(value) => {
          setSlug(value)
          setVersionId(null)
        }}
      />
      {versions.length > 1 && (
        <ChoiceField
          label={t('addPackDialog.version')}
          value={String(libraryPack)}
          choices={versions.map((pack) => ({ value: String(pack.id), label: pack.version }))}
          onChange={(value) => setVersionId(Number(value))}
        />
      )}
    </FormDialog>
  )
}
