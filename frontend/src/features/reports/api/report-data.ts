import { skipToken, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { VersionChoice } from '@/features/reports/lib/version-label'
import type { ItemReport } from '@/features/reports/types/item-report'
import type { ModelReport } from '@/features/reports/types/model-report'

/** Made afresh on each visit: control statuses are those of the day. */
export function useModelReport(threatModelId: number, choice: VersionChoice | undefined) {
  const path = choice === 'working' ? 'report/' : `versions/${choice}/report/`
  return useQuery({
    queryKey: ['threat-models', threatModelId, 'report', choice],
    queryFn:
      choice === undefined
        ? skipToken
        : () => api.get<ModelReport>(`/threat-models/${threatModelId}/${path}`),
    staleTime: 0,
  })
}

export function useItemReport(itemId: number) {
  return useQuery({
    queryKey: ['portfolio-items', itemId, 'report'],
    queryFn: () => api.get<ItemReport>(`/portfolio-items/${itemId}/report/`),
    staleTime: 0,
  })
}
