/** Versions of a threat model: signing, reviewing, comparing, notes and export. */

import i18n from '@/i18n'
import { currentLanguage } from '@/i18n'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getAccessToken, getPage } from '@/lib/api'
import { invalidateModels, threatModelKeys } from './threat-models'
import type {
  BeforeSigning,
  ChangeGroup,
  ModelChange,
  ReviewKind,
  ThreatModelVersion,
} from '@/features/threat-models/types/core'

/** A signed version by its number, or the copy that waits for approval. */
export type VersionRef = number | 'review'

export function useVersions(threatModelId: string) {
  return useQuery({
    queryKey: threatModelKeys.versions(threatModelId),
    queryFn: () => api.get<ThreatModelVersion[]>(`/threat-models/${threatModelId}/versions/`),
  })
}

export function useVersion(threatModelId: string, version: VersionRef) {
  return useQuery({
    queryKey: [...threatModelKeys.versions(threatModelId), version],
    queryFn: () =>
      api.get<ThreatModelVersion>(`/threat-models/${threatModelId}/versions/${version}/`),
    retry: false,
  })
}

/**
 * What changed from `from` to `to`; without `to`, up to the working copy. The
 * server takes only a signed version as `to`.
 */
export function useCompare(
  threatModelId: string,
  comparison: { from: VersionRef; to?: number } | null
) {
  return useQuery({
    queryKey: [...threatModelKeys.versions(threatModelId), 'compare', comparison],
    queryFn: comparison
      ? () =>
          api.get<ChangeGroup[]>(
            `/threat-models/${threatModelId}/versions/${comparison.from}/compare/${
              comparison.to ? `?with=${comparison.to}` : ''
            }`
          )
      : skipToken,
    staleTime: 0,
  })
}

/** What the next version would hold: changes, checks and set-aside threats. */
export function useBeforeSigning(threatModelId: string) {
  return useQuery({
    queryKey: [...threatModelKeys.detail(threatModelId), 'before-signing'],
    queryFn: () => api.get<BeforeSigning>(`/threat-models/${threatModelId}/before-signing/`),
    staleTime: 0,
    gcTime: 0,
  })
}

export function useSignVersion(threatModelId: string, action: 'attest' | 'submit') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (note: string) =>
      api.post<ThreatModelVersion>(`/threat-models/${threatModelId}/${action}/`, { note }),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useApproveVersion(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { comment: string; overrideReason: string }) =>
      api.post<ThreatModelVersion>(`/threat-models/${threatModelId}/versions/review/approve/`, input),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useRequestChanges(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (comment: string) =>
      api.post<ThreatModelVersion>(
        `/threat-models/${threatModelId}/versions/review/request-changes/`,
        { comment }
      ),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useMarkReviewed(threatModelId: string, versionNumber: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { kind: ReviewKind; comment: string }) =>
      api.post<ThreatModelVersion>(
        `/threat-models/${threatModelId}/versions/${versionNumber}/reviews/`,
        input
      ),
    onSuccess: () => invalidateModels(queryClient),
  })
}

/** The newest lines of the change log, with its notes. */
export function useModelChanges(threatModelId: string) {
  return useQuery({
    queryKey: [...threatModelKeys.detail(threatModelId), 'changes'],
    queryFn: () => getPage<ModelChange>(`/threat-models/${threatModelId}/changes/`),
    staleTime: 0,
  })
}

export function useAddNote(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (note: string) =>
      api.post<ModelChange>(`/threat-models/${threatModelId}/notes/`, { note }),
    onSuccess: () => invalidateModels(queryClient),
  })
}

/**
 * Download the working copy, or one version, as a CycloneDX TM-BOM. Returns
 * what the export had to leave out, from the `X-Export-Warnings` header.
 */
export async function exportCycloneDx(
  threatModelId: string,
  version?: VersionRef
): Promise<string[]> {
  const path = version === undefined ? '' : `versions/${version}/`
  const token = getAccessToken()
  const response = await fetch(`/api/threat-models/${threatModelId}/${path}export/cyclonedx/`, {
    headers: {
      'Accept-Language': currentLanguage(),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  })

  if (!response.ok) {
    throw new Error(i18n.t('threat-models:versions.exportFailed', { status: response.status }))
  }

  const blob = await response.blob()
  const contentDisposition = response.headers.get('Content-Disposition')
  const filenameMatch = contentDisposition?.match(/filename="(.+)"/)
  const filename = filenameMatch?.[1] || 'threat-model-cyclonedx.cdx.json'

  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)

  return parseExportWarnings(response.headers.get('X-Export-Warnings'))
}

/** The export warnings header as a list; anything unreadable counts as none. */
export function parseExportWarnings(header: string | null): string[] {
  if (!header) return []
  try {
    const parsed: unknown = JSON.parse(header)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}
