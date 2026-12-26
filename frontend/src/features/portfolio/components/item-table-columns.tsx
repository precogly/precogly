import type { ReactNode } from 'react'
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

const typeColumn: ItemColumn = { header: 'Type', cell: itemTypeLabel }
const owningOrgUnitColumn: ItemColumn = {
  header: 'Owning OU',
  cell: (item) => item.owningOrgUnitName,
}
const criticalityColumn: ItemColumn = { header: 'Criticality', cell: criticalityLabel }

const threatModelColumn: ItemColumn = {
  header: 'Threat models',
  cell: ({ figures }) => {
    if (!figures) return '-'
    if (figures.mainThreatModel) return signOffLabel(figures.mainThreatModel.signOff)
    return figures.total.threats ? 'No threat model' : '-'
  },
}

const controlsColumn: ItemColumn = {
  header: 'Controls verified',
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
  header: 'Requirements',
  cell: ({ figures }) => {
    const requirements = figures?.total.requirements
    if (!requirements?.total) return '-'
    const failing = requirements.failing ? ` · ${requirements.failing} failing` : ''
    return `${requirements.met} met${failing}`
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
