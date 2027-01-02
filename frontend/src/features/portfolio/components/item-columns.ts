import type { ReactNode } from 'react'
import i18n from '@/i18n'
import { criticalityLabel, itemTypeLabel } from '@/features/portfolio/lib/item-display'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

/** A column after "Item" in a table of portfolio items. */
export interface ItemColumn {
  header: string
  cell: (item: PortfolioItem) => ReactNode
}

const typeColumn: ItemColumn = { get header() { return i18n.t('portfolio:typeColumn.header') }, cell: itemTypeLabel }
const owningOrgUnitColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:owningOrgUnitColumn.header')
  },
  cell: (item) => item.owningOrgUnitName,
}
const criticalityColumn: ItemColumn = { get header() { return i18n.t('portfolio:criticalityColumn.header') }, cell: criticalityLabel }
const threatModelsColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:threatModelsColumn.header')
  },
  cell: (item) => item.threatModelCount || i18n.t('portfolio:itemColumns.noThreatModel'),
}

export const PORTFOLIO_COLUMNS = [
  typeColumn,
  owningOrgUnitColumn,
  criticalityColumn,
  threatModelsColumn,
]

export const CHILD_ITEM_COLUMNS = [typeColumn, criticalityColumn, threatModelsColumn]
