import { skipToken, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Plan, PlanInput, PlanTestInput } from '../types/plan'
import { useVerificationMutation } from './controls'

export function usePlans(portfolioItemId: number, includeChildren: boolean, showClosed: boolean) {
  return useQuery({
    queryKey: ['plans', 'list', portfolioItemId, includeChildren, showClosed],
    queryFn: () =>
      api.get<Plan[]>(
        `/verification-plans/?portfolio_item=${portfolioItemId}&include_children=${includeChildren}&show_closed=${showClosed}`
      ),
  })
}

export function usePlan(planId: number | undefined) {
  return useQuery({
    queryKey: ['plans', 'detail', planId],
    queryFn: planId ? () => api.get<Plan>(`/verification-plans/${planId}/`) : skipToken,
    retry: false,
  })
}

export function useCreatePlan() {
  return useVerificationMutation((input: PlanInput) =>
    api.post<Plan>('/verification-plans/', input)
  )
}

export function useUpdatePlan(planId: number) {
  return useVerificationMutation((input: PlanInput) =>
    api.patch<Plan>(`/verification-plans/${planId}/`, input)
  )
}

export function useDeletePlan() {
  return useVerificationMutation((planId: number) =>
    api.delete<void>(`/verification-plans/${planId}/`)
  )
}

export function useClosePlan() {
  return useVerificationMutation((planId: number) =>
    api.post<Plan>(`/verification-plans/${planId}/close/`)
  )
}

export function useAddTests() {
  return useVerificationMutation(
    async ({ planId, tests }: { planId: number; tests: PlanTestInput[] }) => {
      for (const test of tests) {
        await api.post(`/verification-plans/${planId}/add_test/`, test)
      }
    }
  )
}

export function useRemoveTest() {
  return useVerificationMutation((testId: number) => api.delete<void>(`/evidence/${testId}/`))
}
