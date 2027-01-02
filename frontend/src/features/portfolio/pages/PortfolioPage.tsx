import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/error-message'
import { useItemFrameworks } from '@/features/libraries/api/item-packs'
import { useOrgUnits, useScope } from '@/features/organization/api/organizations'
import { usePortfolioFigures, useFrameworkRows } from '@/features/portfolio/api/figures'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { FigureCard } from '@/features/portfolio/components/FigureCard'
import {
  ControlsCard,
  RequirementsCard,
  ThreatsCard,
} from '@/features/portfolio/components/figure-cards'
import { PORTFOLIO_COLUMNS } from '@/features/portfolio/components/item-table-columns'
import { ItemTable } from '@/features/portfolio/components/ItemTable'
import { ScopeSelector } from '@/features/portfolio/components/ScopeSelector'
import { SetupChecklistCard } from '@/features/portfolio/components/SetupChecklistCard'
import { scopeTotals, scopeWaiting } from '@/features/portfolio/lib/figures'
import {
  itemsInScope,
  portfolioLink,
  scopeFromUrl,
  usableScope,
} from '@/features/portfolio/lib/scope'
import type { PortfolioFigures } from '@/features/portfolio/types/figures'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

export function PortfolioPage() {
  const { t } = useTranslation('portfolio')
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const itemsQuery = usePortfolioItems()
  const figuresQuery = usePortfolioFigures()
  const { data: orgUnits = [], isLoading: orgUnitsLoading } = useOrgUnits()
  const { data: savedScope, isLoading: scopeLoading } = useScope()

  const scope = usableScope(scopeFromUrl(params) ?? savedScope, orgUnits)
  const items = itemsInScope(itemsQuery.data ?? [], orgUnits, scope)
  const rows = items.map((item) => ({
    ...item,
    figures: figuresQuery.data?.items[String(item.id)],
  }))
  const isLoading = itemsQuery.isLoading || orgUnitsLoading || scopeLoading
  const failure = itemsQuery.error ?? figuresQuery.error

  const setSearch = (value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value)
    else next.delete('q')
    setParams(next, { replace: true })
  }

  const dropLinkedScope = () => {
    const next = new URLSearchParams(params)
    next.delete('scope')
    next.delete('subOrgUnits')
    setParams(next, { replace: true })
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('portfolioPage.portfolio')}</h1>

      <SetupChecklistCard />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {orgUnits.length > 1 && (
            <ScopeSelector orgUnits={orgUnits} scope={scope} onChange={dropLinkedScope} />
          )}
          {!isLoading && (
            <span className="text-sm text-muted-foreground">
              {t('portfolioPage.items', { count: items.length })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder={t('portfolioPage.findAnItem')}
              aria-label={t('portfolioPage.findAnItem')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <CopyLinkButton path={portfolioLink(search, scope)} />
        </div>
      </div>

      {figuresQuery.data && !isLoading && (
        <PortfolioCards figures={figuresQuery.data} items={items} />
      )}

      <Card>
        <CardContent>
          {isLoading || figuresQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : failure ? (
            <p className="text-sm text-destructive">{errorMessage(failure)}</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('portfolioPage.noItemsInThisScope')}</p>
          ) : (
            <ItemTable items={rows} columns={PORTFOLIO_COLUMNS} search={search} />
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/**
 * The topmost items bring what they inherit, also from items the person can't
 * open; everything set further down is in the one list of all rows.
 */
function useScopeFrameworkCount(items: PortfolioItem[]) {
  const inScope = new Set(items.map((item) => item.id))
  const topIds = items
    .filter((item) => item.parent === null || !inScope.has(item.parent))
    .map((item) => item.id)
  const inherited = useFrameworkRows(topIds)
  const { data: allRows = [] } = useItemFrameworks()
  const rows = [...inherited, ...allRows.filter((row) => inScope.has(row.portfolioItem))]
  return new Set(rows.map((row) => row.framework)).size
}

function PortfolioCards({
  figures,
  items,
}: {
  figures: PortfolioFigures
  items: PortfolioItem[]
}) {
  const { t } = useTranslation('portfolio')
  const itemIds = items.map((item) => item.id)
  const totals = scopeTotals(figures, itemIds)
  const waiting = scopeWaiting(figures.waitingForMe, itemIds)

  const frameworkCount = useScopeFrameworkCount(items)

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <ThreatsCard figures={totals} />
      <ControlsCard figures={totals} />
      <RequirementsCard figures={totals} frameworkCount={frameworkCount} />
      <FigureCard title={t('portfolioCards.waitingForMyReview')} value={waiting.count} detail={waiting.detail} />
    </div>
  )
}
