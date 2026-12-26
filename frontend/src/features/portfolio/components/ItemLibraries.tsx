import { useItemFrameworks, useItemPacks } from '@/features/libraries/api/item-packs'

/** The library packs and frameworks that apply to the item, read only. */
export function ItemLibraries({ itemId }: { itemId: number }) {
  const { data: packs = [] } = useItemPacks(itemId)
  const { data: frameworks = [] } = useItemFrameworks(itemId)
  const lists = [
    { title: 'Library packs', rows: packs },
    { title: 'Frameworks', rows: frameworks },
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
                  {row.portfolioItem !== itemId && (
                    <span className="text-muted-foreground">
                      {' '}
                      · from {row.portfolioItemName}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  )
}
