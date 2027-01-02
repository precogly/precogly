import { skipToken, useQueries, useQuery } from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import type {
  CountermeasureMapping,
  CreateRequirementInput,
  Requirement,
  RequirementInput,
  ThreatsWithoutRequirement,
} from '../types/requirement'
import type { MaybeWaiting } from '../types/control'
import { useWaitingChanges } from './approvals'
import { useVerificationMutation } from './controls'

export function useRequirements(portfolioItemId: number, includeChildren = false) {
  return useQuery({
    queryKey: ['requirements', 'list', portfolioItemId, includeChildren],
    queryFn: () =>
      api.get<Requirement[]>(
        `/requirements/?portfolio_item=${portfolioItemId}&include_children=${includeChildren}&show_closed=true`
      ),
  })
}

export function useRequirement(requirementId: number | undefined, portfolioItemId: number) {
  return useQuery({
    queryKey: ['requirements', 'detail', requirementId, portfolioItemId],
    queryFn: requirementId
      ? () =>
          api.get<Requirement>(
            `/requirements/${requirementId}/?portfolio_item=${portfolioItemId}`
          )
      : skipToken,
    retry: false,
  })
}

export function useThreatsWithoutRequirement(portfolioItemId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['requirements', 'threats-without', portfolioItemId],
    queryFn: enabled
      ? () =>
          api.get<ThreatsWithoutRequirement>(
            `/requirements/threats_without/?portfolio_item=${portfolioItemId}`
          )
      : skipToken,
  })
}

export function useCountermeasureMappings(requirementId: number) {
  return useQuery({
    queryKey: ['requirements', 'mappings', requirementId],
    queryFn: () =>
      getPage<CountermeasureMapping>(`/countermeasure-standards/?requirement=${requirementId}`, {
        pageSize: 200,
      }),
    select: (page) => page.results,
  })
}

export interface AddressableThreat {
  id: number
  displayNumber: string
  name: string
}

/** The threats of the item's threat models, for "Addresses". */
export function useAddressableThreats(portfolioItemId: number, enabled: boolean) {
  const models = useQuery({
    queryKey: ['requirements', 'threat-models', portfolioItemId],
    queryFn: enabled
      ? () => getPage<{ id: number }>(`/threat-models/?portfolio_item=${portfolioItemId}`)
      : skipToken,
  })
  return useQueries({
    queries: (models.data?.results ?? []).map((model) => ({
      queryKey: ['requirements', 'threats', model.id],
      queryFn: () =>
        getPage<AddressableThreat>(`/threats/?threat_model=${model.id}`, { pageSize: 200 }),
    })),
    combine: (results) => results.flatMap((result) => result.data?.results ?? []),
  })
}

export function useCreateRequirement() {
  return useVerificationMutation((input: CreateRequirementInput) =>
    api.post<Requirement>('/requirements/', input)
  )
}

export function useUpdateRequirement(requirementId: number) {
  return useVerificationMutation((input: RequirementInput) =>
    api.patch<Requirement>(`/requirements/${requirementId}/`, input)
  )
}

export function useDeleteRequirement() {
  return useVerificationMutation((requirementId: number) =>
    api.delete<void>(`/requirements/${requirementId}/`)
  )
}

export function useCloseRequirement(requirementId: number) {
  return useVerificationMutation((reason: string) =>
    api.post<MaybeWaiting<Requirement>>(`/requirements/${requirementId}/close/`, { reason })
  )
}

export function useReopenRequirement(requirementId: number) {
  return useVerificationMutation(() =>
    api.post<Requirement>(`/requirements/${requirementId}/reopen/`)
  )
}

export function useLinkControls(requirementId: number, portfolioItemId: number) {
  return useVerificationMutation(async (controlIds: number[]) => {
    for (const control of controlIds) {
      await api.post(`/requirements/${requirementId}/link_control/`, {
        control,
        portfolioItem: portfolioItemId,
      })
    }
  })
}

/** The same link, from the control's side. */
export function useLinkRequirements(controlId: number, portfolioItemId: number) {
  return useVerificationMutation(async (requirementIds: number[]) => {
    for (const requirement of requirementIds) {
      await api.post(`/requirements/${requirement}/link_control/`, {
        control: controlId,
        portfolioItem: portfolioItemId,
      })
    }
  })
}

export function useUnlinkControl(requirementId: number, portfolioItemId: number) {
  return useVerificationMutation(({ control, reason }: { control: number; reason?: string }) =>
    api.post<MaybeWaiting<Requirement>>(`/requirements/${requirementId}/unlink_control/`, {
      control,
      portfolioItem: portfolioItemId,
      reason,
    })
  )
}

/** Whether closing it, or unlinking a control from it, waits for approval. */
export function useWaitingRequirementChange(portfolioItemId: number, requirementId: number) {
  const { data: changes = [] } = useWaitingChanges(portfolioItemId, false)
  return changes.some((change) => change.requirement === requirementId)
}
