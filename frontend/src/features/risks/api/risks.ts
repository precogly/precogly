/** Risks, responses and risk assessments. backend/apps/risks/views.py */

import { skipToken, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import type {
  Assessment,
  AssessmentInput,
  AssessmentRisks,
  ChangedRisk,
  Linkable,
  OwaspGroup,
  ResponseInput,
  Risk,
  RiskDetail,
  RiskInput,
  RiskResponse,
} from '../types/risk'

export const riskKeys = {
  list: (itemId: number | 'all', showRetired = false) =>
    ['risks', 'list', itemId, showRetired] as const,
  detail: (id: number) => ['risks', 'detail', id] as const,
  linkable: (itemId: number) => ['risks', 'linkable', itemId] as const,
  owaspFactors: ['risks', 'owasp-factors'] as const,
  assessments: (itemId: number) => ['risk-assessments', 'list', itemId] as const,
  assessment: (id: number) => ['risk-assessments', 'detail', id] as const,
  assessmentRisks: (id: number) => ['risk-assessments', 'risks', id] as const,
  changedSince: (id: number) => ['risk-assessments', 'changed-since', id] as const,
}

/** The risks of one item, or with 'all' the Risk Register. */
export function useRisks(itemId: number | 'all', showRetired = false) {
  const query = new URLSearchParams()
  if (itemId !== 'all') query.set('portfolio_item', String(itemId))
  if (showRetired) query.set('show_retired', 'true')
  return useQuery({
    queryKey: riskKeys.list(itemId, showRetired),
    queryFn: () => api.get<Risk[]>(`/risks/?${query}`),
  })
}

export function useRisk(id: number | undefined) {
  return useQuery({
    queryKey: riskKeys.detail(id ?? 0),
    queryFn: id ? () => api.get<RiskDetail>(`/risks/${id}/`) : skipToken,
    retry: false,
  })
}

export function useLinkable(itemId: number) {
  return useQuery({
    queryKey: riskKeys.linkable(itemId),
    queryFn: () => api.get<Linkable>(`/risks/linkable/?portfolio_item=${itemId}`),
  })
}

export function useOwaspFactors() {
  return useQuery({
    queryKey: riskKeys.owaspFactors,
    queryFn: () => api.get<OwaspGroup[]>('/risks/owasp-factors/'),
    staleTime: Infinity,
  })
}

/** The signed versions of some threat models, for "what triggered it". */
export function useSignedVersions(models: Array<{ id: number; name: string }>) {
  return useQueries({
    queries: models.map((model) => ({
      queryKey: ['threat-model-versions', model.id, 'signed'],
      queryFn: async () => {
        const page = await getPage<{ id: number; number: number | null }>(
          `/threat-models/${model.id}/versions/`
        )
        return page.results
          .filter((version) => version.number !== null)
          .map((version) => ({ id: version.id, label: `${model.name} v${version.number}` }))
      },
    })),
    combine: (results) => results.flatMap((result) => result.data ?? []),
  })
}

/** A change to a risk or an assessment shows in all of these. */
function useRiskMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all(
        ['risks', 'risk-assessments', 'activity', 'portfolio-items'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] })
        )
      ),
  })
}

export function useSaveRisk() {
  return useRiskMutation(({ id, data }: { id?: number; data: RiskInput }) =>
    id ? api.patch<RiskDetail>(`/risks/${id}/`, data) : api.post<RiskDetail>('/risks/', data)
  )
}

export function useDeleteRisk() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/risks/${id}/`),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: riskKeys.detail(id) })
      for (const key of ['risks', 'risk-assessments', 'activity', 'portfolio-items']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
    },
  })
}

export function useSaveResponse() {
  return useRiskMutation(({ id, data }: { id?: number; data: ResponseInput }) =>
    id
      ? api.patch<RiskResponse>(`/risk-responses/${id}/`, data)
      : api.post<RiskResponse>('/risk-responses/', data)
  )
}

export function useDeleteResponse() {
  return useRiskMutation((id: number) => api.delete<void>(`/risk-responses/${id}/`))
}

export function useAssessments(itemId: number) {
  return useQuery({
    queryKey: riskKeys.assessments(itemId),
    queryFn: () => api.get<Assessment[]>(`/risk-assessments/?portfolio_item=${itemId}`),
  })
}

export function useAssessment(id: number | undefined) {
  return useQuery({
    queryKey: riskKeys.assessment(id ?? 0),
    queryFn: id ? () => api.get<Assessment>(`/risk-assessments/${id}/`) : skipToken,
    retry: false,
  })
}

export function useAssessmentRisks(id: number) {
  return useQuery({
    queryKey: riskKeys.assessmentRisks(id),
    queryFn: () => api.get<AssessmentRisks>(`/risk-assessments/${id}/risks/`),
  })
}

export function useChangedSince(id: number | undefined) {
  return useQuery({
    queryKey: riskKeys.changedSince(id ?? 0),
    queryFn: id
      ? () => api.get<ChangedRisk[]>(`/risk-assessments/${id}/changed-since/`)
      : skipToken,
  })
}

export function useSaveAssessment() {
  return useRiskMutation(({ id, data }: { id?: number; data: AssessmentInput }) =>
    id
      ? api.patch<Assessment>(`/risk-assessments/${id}/`, data)
      : api.post<Assessment>('/risk-assessments/', data)
  )
}

export function useDeleteAssessment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/risk-assessments/${id}/`),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: riskKeys.assessment(id) })
      queryClient.invalidateQueries({ queryKey: ['risk-assessments'] })
      queryClient.invalidateQueries({ queryKey: ['risks'] })
    },
  })
}

export function useLeaveOut(assessmentId: number) {
  return useRiskMutation((input: { risk: number; reason: string }) =>
    api.post<Assessment>(`/risk-assessments/${assessmentId}/leave-out/`, input)
  )
}

export function useSubmitAssessment(assessmentId: number) {
  return useRiskMutation(async (data: AssessmentInput) => {
    await api.patch<Assessment>(`/risk-assessments/${assessmentId}/`, data)
    return api.post<Assessment>(`/risk-assessments/${assessmentId}/submit/`)
  })
}

export function useApproveAssessment(assessmentId: number) {
  return useRiskMutation((input: { comment: string; overrideReason: string }) =>
    api.post<Assessment>(`/risk-assessments/${assessmentId}/approve/`, input)
  )
}

export function useRequestChanges(assessmentId: number) {
  return useRiskMutation((comment: string) =>
    api.post<Assessment>(`/risk-assessments/${assessmentId}/request-changes/`, { comment })
  )
}
