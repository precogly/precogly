import { skipToken, useQueries, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { itemPackKeys } from '@/features/libraries/api/item-packs'
import type { ItemFramework } from '@/features/libraries/types/packs'
import type { ItemOverview, PortfolioFigures } from '@/features/portfolio/types/figures'
import { portfolioKeys } from './portfolio'

export function usePortfolioFigures() {
  return useQuery({
    queryKey: [...portfolioKeys.all, 'figures'],
    queryFn: () => api.get<PortfolioFigures>('/portfolio-items/figures/'),
  })
}

export function useItemOverview(itemId: number | undefined) {
  return useQuery({
    queryKey: [...portfolioKeys.all, itemId, 'overview'],
    queryFn: itemId
      ? () => api.get<ItemOverview>(`/portfolio-items/${itemId}/overview/`)
      : skipToken,
  })
}

/**
 * The frameworks set on these items or above them. Asked per item, so that a
 * framework inherited from an item the person can't open is still counted.
 */
export function useFrameworkRows(itemIds: number[]): ItemFramework[] {
  return useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: [...itemPackKeys.frameworks, itemId],
      queryFn: () => api.get<ItemFramework[]>(`/item-frameworks/?portfolio_item=${itemId}`),
    })),
    combine: (results) => results.flatMap((result) => result.data ?? []),
  })
}
