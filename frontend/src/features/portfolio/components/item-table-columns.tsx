import type { ReactNode } from 'react'
import i18n from '@/i18n'
import { rollUpLabel, signOffLabel } from '@/features/portfolio/lib/figures'
import { criticalityLabel, itemTypeLabel } from '@/features/portfolio/lib/item-display'
import type { ItemFigures } from '@/features/portfolio/types/figures'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

/** What a row of the item tree needs. */
export type ItemRowData = Pick<
  PortfolioItem,
  'id' | 'name' | 'parent' | 'typeName' | 'criticality'
> & {
  owningOrgUnitName?: string
  figures?: ItemFigures
}

/** A column after "Item" in a table of portfolio items. */
export interface ItemColumn {
  header: string
  cell: (item: ItemRowData) => ReactNode
}

const typeColumn: ItemColumn = { get header() { return i18n.t('portfolio:typeColumn.header') }, cell: itemTypeLabel }
const owningOrgUnitColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:owningOrgUnitColumn.header')
  },
  cell: (item) => item.owningOrgUnitName,
}
const criticalityColumn: ItemColumn = { get header() { return i18n.t('portfolio:criticalityColumn.header') }, cell: criticalityLabel }

const threatModelColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:threatModelColumn.header')
  },
  cell: ({ figures }) => {
    if (!figures) return '-'
    if (figures.mainThreatModel) return signOffLabel(figures.mainThreatModel.signOff)
    return figures.total.threats ? i18n.t('portfolio:itemTableColumns.noThreatModel') : '-'
  },
}

const controlsColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:controlsColumn.header')
  },
  cell: ({ figures }) => {
    const controls = figures?.total.controls
    if (!figures || !controls?.total) return '-'
    const rollUp = rollUpLabel(figures)
    return (
      <>
        {controls.verified} / {controls.total}
        {rollUp && <span className="ml-1 text-xs">{rollUp}</span>}
      </>
    )
  },
}

const requirementsColumn: ItemColumn = {
  get header() {
    return i18n.t('portfolio:requirementsColumn.header')
  },
  cell: ({ figures }) => {
    const requirements = figures?.total.requirements
    if (!requirements?.total) return '-'
    const { met, failing } = requirements
    return failing
      ? i18n.t('portfolio:itemTableColumns.metAndFailing', { met, failing })
      : i18n.t('portfolio:itemTableColumns.met', { met })
  },
}

export const PORTFOLIO_COLUMNS = [
  typeColumn,
  owningOrgUnitColumn,
  criticalityColumn,
  threatModelColumn,
  controlsColumn,
  requirementsColumn,
]

export const CHILD_ITEM_COLUMNS = [
  typeColumn,
  criticalityColumn,
  threatModelColumn,
  controlsColumn,
  requirementsColumn,
]
