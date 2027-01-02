import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useItemFrameworks, useItemPacks } from '@/features/libraries/api/item-packs'
import { ItemPacksDialog } from '@/features/organization/components/ItemPacksDialog'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

/** What applies to the item. An Admin or an admin of its OU can change it here. */
export function ItemLibraries({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { data: packs = [] } = useItemPacks(item.id)
  const { data: frameworks = [] } = useItemFrameworks(item.id)
  const [isEditing, setIsEditing] = useState(false)
  const lists = [
    { title: t('common:components'), rows: packs.filter((row) => row.packType === 'components') },
    { title: t('itemLibraries.requirements'), rows: frameworks },
    { title: t('itemLibraries.taxonomies'), rows: packs.filter((row) => row.packType === 'taxonomy') },
  ]

  return (
    <div className="space-y-3 text-sm">
      {lists.map(({ title, rows }) => (
        <div key={title}>
          <h3 className="text-muted-foreground">{title}</h3>
          {rows.length === 0 ? (
            <p>-</p>
          ) : (
            <ul>
              {rows.map((row) => (
                <li key={row.id}>
                  {row.name} {row.version}
                  {row.portfolioItem !== item.id && (
                    <span className="text-muted-foreground">
                      {' '}
                      {t('itemLibraries.from', { portfolioItemName: row.portfolioItemName })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      {item.maySetPacks && (
        <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
          <Pencil className="mr-2 h-4 w-4" />
          {t('common:edit')}
        </Button>
      )}
      {isEditing && <ItemPacksDialog item={item} onClose={() => setIsEditing(false)} />}
    </div>
  )
}
