import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Package } from 'lucide-react'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useFrameworks } from '@/features/compliance/api/compliance'
import { useItemFrameworks, useItemPacks } from '@/features/libraries/api/item-packs'
import { usePacks } from '@/features/libraries/api/packs'
import type { LibraryPackListItem } from '@/features/libraries/types/packs'
import { errorMessage } from '@/lib/error-message'
import { itemsByVersion } from '../lib/items-by-version'
import { byPackType } from '../lib/pack-types'
import { groupByPack } from '../lib/versions'
import { ImportedPackRow } from './ImportedPackRow'
import { RemoveVersionDialog } from './RemoveVersionDialog'

export function ImportedView() {
  const { t } = useTranslation('libraries')
  const { isAdmin } = useWorkspace()
  const packs = usePacks()
  const itemPacks = useItemPacks()
  const itemFrameworks = useItemFrameworks()
  const frameworks = useFrameworks()
  const [removing, setRemoving] = useState<LibraryPackListItem | null>(null)

  if (packs.error) {
    return <p className="text-sm text-destructive">{errorMessage(packs.error)}</p>
  }
  if (!packs.data) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />

  if (packs.data.length === 0) {
    return (
      <div className="rounded-lg border py-12 text-center">
        <Package className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
        <h3 className="mb-2 text-lg font-medium">{t('importedView.noPacksImported')}</h3>
        <p className="text-muted-foreground">
          {t('importedView.importAPackFromTheCatalog')}
        </p>
      </div>
    )
  }

  const itemNames = itemsByVersion(
    itemPacks.data ?? [],
    itemFrameworks.data ?? [],
    frameworks.data ?? []
  )

  return (
    <div className="space-y-6">
      {byPackType(groupByPack(packs.data), (group) => group.versions[0].packType).map((list) => (
        <section key={list.type} className="space-y-3" aria-label={list.heading}>
          <h2 className="text-lg font-semibold">
            {list.heading}{' '}
            <span className="font-normal text-muted-foreground">({list.packs.length})</span>
          </h2>
          {list.packs.map((group) => (
            <ImportedPackRow
              key={group.slug}
              group={group}
              itemNamesByVersion={itemNames}
              isAdmin={isAdmin}
              onRemove={setRemoving}
            />
          ))}
        </section>
      ))}
      {removing && <RemoveVersionDialog pack={removing} onClose={() => setRemoving(null)} />}
    </div>
  )
}
