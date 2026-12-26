/** Entries an Admin adds by hand. Admins only, also to read. */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type {
  ByHandComponent,
  ByHandCountermeasure,
  ByHandRequirement,
  ByHandThreat,
} from '@/features/libraries/types/libraries'

export interface ByHandEntries {
  components: ByHandComponent
  threats: ByHandThreat
  countermeasures: ByHandCountermeasure
  requirements: ByHandRequirement
}

export type ByHandType = keyof ByHandEntries

export function useByHandEntries<Type extends ByHandType>(type: Type) {
  return useQuery({
    queryKey: ['by-hand', type],
    queryFn: () => api.get<ByHandEntries[Type][]>(`/by-hand/${type}/`),
  })
}

export function useSaveByHandEntry(type: ByHandType) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id?: number; data: object }) =>
      id ? api.patch(`/by-hand/${type}/${id}/`, data) : api.post(`/by-hand/${type}/`, data),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

export function useDeleteByHandEntry(type: ByHandType) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`/by-hand/${type}/${id}/`),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}
