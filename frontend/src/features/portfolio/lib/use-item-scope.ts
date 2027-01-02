import { useSearchParams } from 'react-router-dom'
import { useOrgUnits, useScope } from '@/features/organization/api/organizations'
import { usePortfolioItems } from '../api/portfolio'
import type { PortfolioItem } from '../types/portfolio'
import { itemsInScope, scopeFromUrl, usableScope, writeScope } from './scope'

/** The scope over the root item's lists. Other items show no selector. */
export function useItemScope(item: PortfolioItem) {
  const [params, setParams] = useSearchParams()
  const { data: orgUnits = [] } = useOrgUnits()
  const { data: savedScope } = useScope()
  const { data: items = [] } = usePortfolioItems()
  const applies = item.parent === null && orgUnits.length > 1
  const scope = usableScope(scopeFromUrl(params) ?? savedScope, orgUnits)
  const itemIds =
    applies && scope.orgUnit !== null
      ? new Set(itemsInScope(items, orgUnits, scope).map((kept) => kept.id))
      : null

  return {
    applies,
    orgUnits,
    scope,
    covers: (itemId: number) => itemIds === null || itemIds.has(itemId),
    linkTo: (path: string) => {
      const query = applies ? writeScope(params, scope) : params
      return query.size ? `${path}?${query}` : path
    },
    dropLinkedScope: () => setParams(writeScope(params, null), { replace: true }),
  }
}
