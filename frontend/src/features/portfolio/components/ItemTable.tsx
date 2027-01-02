import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { itemRows } from '@/features/portfolio/lib/item-rows'
import type { ItemColumn, ItemRowData } from './item-table-columns'

interface ItemTableProps {
  items: ItemRowData[]
  columns: ItemColumn[]
  search?: string
}

export function ItemTable({ items, columns, search = '' }: ItemTableProps) {
  const { t } = useTranslation('portfolio')
  const [collapsedIds, setCollapsedIds] = useState<ReadonlySet<number>>(new Set())
  const rows = itemRows(items, search, collapsedIds)
  const isSearching = search.trim() !== ''

  const toggle = (itemId: number) => {
    const next = new Set(collapsedIds)
    if (!next.delete(itemId)) next.add(itemId)
    setCollapsedIds(next)
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('itemTable.item')}</TableHead>
          {columns.map((column) => (
            <TableHead key={column.header}>{column.header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ node: item, depth, hasChildren }) => {
          const isCollapsed = !isSearching && collapsedIds.has(item.id)
          return (
            <TableRow key={item.id}>
              <TableCell>
                <div className="flex items-center gap-1" style={{ paddingLeft: depth * 20 }}>
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={() => toggle(item.id)}
                      disabled={isSearching}
                      aria-expanded={!isCollapsed}
                      aria-label={`${isCollapsed ? t('itemTable.expand') : t('itemTable.collapse')} ${item.name}`}
                      className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  ) : (
                    <span className="w-5" />
                  )}
                  <Link to={`/portfolio/${item.id}`} className="font-medium hover:underline">
                    {item.name}
                  </Link>
                  {item.parent === null && (
                    <span className="ml-1 text-xs text-muted-foreground">{t('itemTable.root')}</span>
                  )}
                </div>
              </TableCell>
              {columns.map((column) => (
                <TableCell key={column.header} className="text-muted-foreground">
                  {column.cell(item)}
                </TableCell>
              ))}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
