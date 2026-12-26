import type { ReactNode } from 'react'
import { criticalityLabel, itemTypeLabel } from '@/features/portfolio/lib/item-display'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

/** A column after "Item" in a table of portfolio items. */
export interface ItemColumn {
  header: string
  cell: (item: PortfolioItem) => ReactNode
}

const typeColumn: ItemColumn = { header: 'Type', cell: itemTypeLabel }
const owningOrgUnitColumn: ItemColumn = {
  header: 'Owning OU',
  cell: (item) => item.owningOrgUnitName,
}
const criticalityColumn: ItemColumn = { header: 'Criticality', cell: criticalityLabel }
const threatModelsColumn: ItemColumn = {
  header: 'Threat models',
  cell: (item) => item.threatModelCount || 'No threat model',
}

export const PORTFOLIO_COLUMNS = [
  typeColumn,
  owningOrgUnitColumn,
  criticalityColumn,
  threatModelsColumn,
]

export const CHILD_ITEM_COLUMNS = [typeColumn, criticalityColumn, threatModelsColumn]
