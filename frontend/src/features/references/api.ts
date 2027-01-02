/** Links between a record here and records in other tools. backend/apps/references/views.py */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { activityKeys } from '@/features/verifications/api/activity'
import { api, fetchAllPages } from '@/lib/api'
import { subjectQuery } from './lib/reference-text'
import type { ExternalReference, ExternalReferenceInput, ReferenceSubject } from './types'

const REFERENCES_KEY = ['external-references'] as const

export function useExternalReferences(subject: ReferenceSubject) {
  return useQuery({
    queryKey: [...REFERENCES_KEY, subject],
    queryFn: () =>
      fetchAllPages<ExternalReference>(`/external-references/?${subjectQuery(subject)}`),
  })
}

function useReferenceMutation<Input>(mutationFn: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: REFERENCES_KEY }),
        queryClient.invalidateQueries({ queryKey: activityKeys.all }),
      ]),
  })
}

/** Without an id a new reference on the subject, else the changed one. */
export function useSaveReference(subject: ReferenceSubject) {
  return useReferenceMutation(({ id, ...input }: ExternalReferenceInput & { id?: number }) =>
    id === undefined
      ? api.post('/external-references/', { ...input, ...subject })
      : api.patch(`/external-references/${id}/`, input)
  )
}

export function useDeleteReference() {
  return useReferenceMutation((id: number) => api.delete(`/external-references/${id}/`))
}
