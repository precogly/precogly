/** What the business needs from an item and those below it.
 *  backend/apps/systems/objectives.py */

import i18n from '@/i18n'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Owned } from '@/types/verification'

export type ObjectiveCriticality = 'minimal' | 'low' | 'moderate' | 'high' | 'critical'

export const OBJECTIVE_CRITICALITY_LABELS: Record<ObjectiveCriticality, string> = {
  get critical() {
    return i18n.t('portfolio:objectiveCriticalityLabels.critical')
  },
  get high() {
    return i18n.t('portfolio:objectiveCriticalityLabels.high')
  },
  get moderate() {
    return i18n.t('portfolio:objectiveCriticalityLabels.moderate')
  },
  get low() {
    return i18n.t('portfolio:objectiveCriticalityLabels.low')
  },
  get minimal() {
    return i18n.t('portfolio:objectiveCriticalityLabels.minimal')
  },
}

export interface BusinessObjective extends Owned {
  id: number
  refId: string
  portfolioItem: number
  itemName: string
  name: string
  description: string
  criticality: ObjectiveCriticality | ''
  displayOrder: number
  canEdit: boolean
  /** What points at it, of what the caller can read. */
  tracedFrom: { risks: number; threats: Array<{ itemName: string; count: number }> }
}

export type BusinessObjectiveInput = Partial<
  Pick<
    BusinessObjective,
    | 'portfolioItem'
    | 'name'
    | 'description'
    | 'criticality'
    | 'displayOrder'
    | 'owner'
    | 'ownerName'
  >
>

/** The item's own objectives and those of the items above it. */
export function useBusinessObjectives(itemId: number) {
  return useQuery({
    queryKey: ['business-objectives', itemId],
    queryFn: () => api.get<BusinessObjective[]>(`/business-objectives/?portfolio_item=${itemId}`),
  })
}

function useObjectiveMutation<Input>(mutationFn: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    // Risks show the names of their objectives.
    onSettled: () =>
      Promise.all(
        ['business-objectives', 'risks'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        )
      ),
  })
}

export function useSaveObjective() {
  return useObjectiveMutation(({ id, data }: { id?: number; data: BusinessObjectiveInput }) =>
    id ? api.patch(`/business-objectives/${id}/`, data) : api.post('/business-objectives/', data)
  )
}

export function useDeleteObjective() {
  return useObjectiveMutation((id: number) => api.delete(`/business-objectives/${id}/`))
}

/** Numbers the objectives in the order given. */
export function useReorderObjectives() {
  return useObjectiveMutation((ordered: BusinessObjective[]) =>
    Promise.all(
      ordered.flatMap((objective, position) =>
        objective.displayOrder === position
          ? []
          : [api.patch(`/business-objectives/${objective.id}/`, { displayOrder: position })]
      )
    )
  )
}
