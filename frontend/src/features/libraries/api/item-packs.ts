/** The pack versions and requirement sets set on portfolio items. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type {
  FrameworkSize,
  ItemFramework,
  ItemPack,
  ItemRemovalPreview,
  SetFrameworkResponse,
} from '@/features/libraries/types/packs'

export const itemPackKeys = {
  packs: ['item-packs'] as const,
  frameworks: ['item-frameworks'] as const,
}

/** With an item: its own and inherited rows. Without: every row the person can see. */
export function useItemPacks(portfolioItemId?: number) {
  return useQuery({
    queryKey: [...itemPackKeys.packs, portfolioItemId ?? 'all'],
    queryFn: () =>
      api.get<ItemPack[]>(
        portfolioItemId ? `/item-packs/?portfolio_item=${portfolioItemId}` : '/item-packs/'
      ),
  })
}

export function useItemFrameworks(portfolioItemId?: number) {
  return useQuery({
    queryKey: [...itemPackKeys.frameworks, portfolioItemId ?? 'all'],
    queryFn: () =>
      api.get<ItemFramework[]>(
        portfolioItemId
          ? `/item-frameworks/?portfolio_item=${portfolioItemId}`
          : '/item-frameworks/'
      ),
  })
}

/** What applies to items changes suggestions, requirements and statuses. */
function useLibraryMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries() })
}

export function useSetItemPack() {
  return useLibraryMutation((input: { portfolioItem: number; libraryPack: number }) =>
    api.post<ItemPack>('/item-packs/', input)
  )
}

export function useRemoveItemPack() {
  return useLibraryMutation((rowId: number) => api.delete(`/item-packs/${rowId}/`))
}

/** What taking a row off its item would do, for the question before it. */
export function useRemovalPreview(kind: 'item-packs' | 'item-frameworks', rowId: number) {
  return useQuery({
    queryKey: [kind, 'removal-preview', rowId],
    queryFn: () => api.get<ItemRemovalPreview>(`/${kind}/${rowId}/removal-preview/`),
    gcTime: 0,
  })
}

export function useSetItemFramework() {
  return useLibraryMutation(
    (input: { portfolioItem: number; framework: number; requirements?: number[] }) =>
      api.post<SetFrameworkResponse>('/item-frameworks/', input)
  )
}

export function useRemoveItemFramework() {
  return useLibraryMutation((rowId: number) => api.delete(`/item-frameworks/${rowId}/`))
}

export function useFrameworkSize(portfolioItemId: number, requirementCount: number) {
  return useQuery({
    queryKey: [...itemPackKeys.frameworks, 'size', portfolioItemId, requirementCount],
    queryFn: () =>
      api.get<FrameworkSize>(
        `/item-frameworks/size/?portfolio_item=${portfolioItemId}&requirements=${requirementCount}`
      ),
    enabled: requirementCount > 0,
  })
}
