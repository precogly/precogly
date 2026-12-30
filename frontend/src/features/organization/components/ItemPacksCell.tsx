import { useTranslation } from 'react-i18next'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

/** A tree table cell: what is set on the item itself, and whether it inherits. */
export function ItemPacksCell({
  item,
  rows,
}: {
  item: PortfolioItem
  rows: Array<{ portfolioItem: number; name: string }>
}) {
  const { t } = useTranslation('organization')
  const own = rows.filter((row) => row.portfolioItem === item.id).map((row) => row.name)
  const above = new Set(item.path.map((ancestor) => ancestor.id))
  const inherits = rows.some(
    (row) => row.portfolioItem !== item.id && above.has(row.portfolioItem)
  )
  return (
    <>
      {own.join(', ')}
      {inherits && (
        <span className="text-muted-foreground">{own.length ? t('itemPacksCell.inherited') : t('itemPacksCell.inheritedLowercase')}</span>
      )}
      {!inherits && own.length === 0 && '-'}
    </>
  )
}
