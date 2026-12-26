/** Evidence and plan tests. backend/apps/controls/views.py */

import { skipToken, useQuery } from '@tanstack/react-query'
import { api, fetchAllPages } from '@/lib/api'
import { useVerificationMutation } from './controls'
import type { AddEvidenceInput, Evidence, ReviewResult } from '../types/evidence'
import type { WebLink } from '@/features/portfolio/types/portfolio'

export const evidenceKeys = {
  all: ['evidence'] as const,
  list: (query: string) => ['evidence', 'list', query] as const,
  detail: (id: number) => ['evidence', id] as const,
  coverable: (itemId: number) => ['requirements', 'coverable', itemId] as const,
}

/** `query` is the query string, such as `control=9` or `control=9&state=open`. */
export function useEvidenceList(query: string | null) {
  return useQuery({
    queryKey: evidenceKeys.list(query ?? ''),
    queryFn: query ? () => fetchAllPages<Evidence>(`/evidence/?${query}`) : skipToken,
  })
}

export function useEvidence(id: number | undefined) {
  return useQuery({
    queryKey: evidenceKeys.detail(id ?? 0),
    queryFn: id ? () => api.get<Evidence>(`/evidence/${id}/`) : skipToken,
  })
}

export interface CoverableRequirement {
  id: number
  code: string
  frameworkName: string
  name: string
}

/** The requirements of an item that a piece of evidence can cover. */
export function useCoverableRequirements(itemId: number) {
  return useQuery({
    queryKey: evidenceKeys.coverable(itemId),
    queryFn: () => api.get<CoverableRequirement[]>(`/requirements/?portfolio_item=${itemId}`),
  })
}

export function useAddEvidence() {
  return useVerificationMutation((input: AddEvidenceInput) =>
    api.post<Evidence>('/evidence/', input)
  )
}

/** Fills in an open test, or corrects what still waits for review. */
export function useEditEvidence() {
  return useVerificationMutation(
    ({ id, ...content }: { id: number; text: string; links: WebLink[] }) =>
      api.patch<Evidence>(`/evidence/${id}/`, content)
  )
}

export function useDeleteEvidence() {
  return useVerificationMutation((id: number) => api.delete<void>(`/evidence/${id}/`))
}

export function useReviewEvidence() {
  return useVerificationMutation(
    ({ id, ...review }: { id: number; results: ReviewResult[]; overrideReason: string }) =>
      api.post<Evidence>(`/evidence/${id}/review/`, review)
  )
}
