/**
 * What only the item page does with threat models. Creating and importing are
 * in features/threat-models/api.
 */

import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import type { SignOff, ThreatModelVersion } from '@/features/portfolio/types/sign-off'
import { portfolioKeys } from './portfolio'

export interface ListedThreatModel {
  id: number
  name: string
  isMain: boolean
  signOff: SignOff
  retiredAt: string | null
}

export interface DeletePreview {
  threatModel: { id: number; name: string }
  canBeDeleted: boolean
  signedVersions: number
  diagrams: string[]
  components: number
  flows: number
  threats: number
  controlsThatStay: number
  /** Only for the main model: which one can take its place. */
  newMainChoices: Array<{ id: number; name: string }>
}

export interface RequirementLeftOpen {
  id: number
  code: string
  name: string
  status: string
  suggestedReason: string
}

export interface LoggedChange {
  id: number
  kind: 'change' | 'note'
  summary: string
  actor: { id: number; name: string; email: string } | null
  client: string
  createdAt: string
}

export function useItemThreatModels(itemId: number) {
  return useQuery({
    queryKey: ['threat-models', { portfolioItemId: itemId, includeRetired: true }],
    queryFn: async () =>
      (
        await getPage<ListedThreatModel>(
          `/threat-models/?portfolio_item=${itemId}&include_retired=true`,
          { pageSize: 200 }
        )
      ).results,
  })
}

export function useThreatModelVersions(threatModelId: number | undefined) {
  return useQuery({
    queryKey: ['threat-models', threatModelId, 'versions'],
    queryFn: threatModelId
      ? () => api.get<ThreatModelVersion[]>(`/threat-models/${threatModelId}/versions/`)
      : skipToken,
  })
}

/** The newest entries of the change log, newest first. */
export function useThreatModelChanges(threatModelId: number) {
  return useQuery({
    queryKey: ['threat-models', threatModelId, 'changes'],
    queryFn: () =>
      getPage<LoggedChange>(`/threat-models/${threatModelId}/changes/`, { pageSize: 200 }),
  })
}

/** The whole change log, newest first, a page at a time. */
export function useAllThreatModelChanges(threatModelId: number) {
  return useInfiniteQuery({
    queryKey: ['threat-models', threatModelId, 'changes', 'all'],
    queryFn: ({ pageParam }) =>
      getPage<LoggedChange>(`/threat-models/${threatModelId}/changes/`, {
        page: pageParam,
        pageSize: 50,
      }),
    initialPageParam: 1,
    getNextPageParam: (page, _pages, pageNumber) => (page.next ? pageNumber + 1 : undefined),
    staleTime: 0,
  })
}

export function useDeletePreview(threatModelId: number) {
  return useQuery({
    queryKey: ['threat-models', threatModelId, 'delete-preview'],
    queryFn: () => api.get<DeletePreview>(`/threat-models/${threatModelId}/delete_preview/`),
    gcTime: 0,
  })
}

function useModelMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['threat-models'] })
      queryClient.invalidateQueries({ queryKey: portfolioKeys.all })
      queryClient.invalidateQueries({ queryKey: ['diagrams'] })
    },
  })
}

export function useMakeMainThreatModel() {
  return useModelMutation((id: number) =>
    api.post<{ id: number; isMain: boolean }>(`/threat-models/${id}/make-main/`)
  )
}

export function useBringBackThreatModel() {
  return useModelMutation((id: number) =>
    api.post<{ id: number; isMain: boolean }>(`/threat-models/${id}/bring-back/`)
  )
}

/** Retiring or deleting. ``newMain`` picks the next main model. */
export function useRemoveThreatModel() {
  return useModelMutation(
    ({ id, action, newMain }: { id: number; action: 'retire' | 'delete'; newMain?: number }) => {
      type Answer = { requirementsLeftOpen: RequirementLeftOpen[] }
      if (action === 'retire') {
        return api.post<Answer>(`/threat-models/${id}/retire/`, newMain ? { newMain } : {})
      }
      const query = newMain ? `?new_main=${newMain}` : ''
      return api.delete<Answer>(`/threat-models/${id}/${query}`)
    }
  )
}
