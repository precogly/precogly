/** Threats, their controls and what the library suggests. backend/apps/threats/views.py */

import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { skipToken, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import type { TaxonomyEntry } from '@/types/domain'
import type {
  CreateThreatInput,
  DismissedSuggestion,
  LeftRequirement,
  LibraryCountermeasure,
  LibraryPick,
  LibraryThreat,
  LinkControlInput,
  SuggestedControl,
  Suggestions,
  TargetRef,
  Threat,
  ThreatAnalysis,
  ThreatControlLink,
  ThreatInput,
  TriageOutcome,
} from '../types/threat'

export const threatKeys = {
  analysis: (threatModelId: string) => ['threat-models', threatModelId, 'threats'] as const,
  suggestions: (threatModelId: string) => ['threat-models', threatModelId, 'suggested-threats'] as const,
  suggestedControls: (threatId: number) => ['threat-models', 'suggested-controls', threatId] as const,
  dismissed: (threatModelId: string) => ['threat-models', threatModelId, 'dismissed'] as const,
  library: (threatModelId: string, search: string) => ['threat-library', threatModelId, search] as const,
}

/** What shows something about threats or the controls on them. */
const AFFECTED = new Set([
  'threat-models',
  'threat-model-abuse-cases',
  'threat-model-use-cases',
  'portfolio-items',
  'controls',
  'requirements',
  'risks',
])

export function invalidateThreatReaders(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => AFFECTED.has(String(query.queryKey[0])),
  })
}

function useThreatMutation<Input, Output>(
  mutationFn: (input: Input) => Promise<Output>,
  onDone?: (output: Output) => void
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (output) => {
      onDone?.(output)
      return invalidateThreatReaders(queryClient)
    },
  })
}

// ---------------------------------------------------------------------------
// Threats
// ---------------------------------------------------------------------------

/** Every threat of the model, with where each sits on the diagrams. */
export function useThreatAnalysis(threatModelId: string | null | undefined) {
  return useQuery({
    queryKey: threatKeys.analysis(threatModelId ?? ''),
    queryFn: threatModelId
      ? () => api.get<ThreatAnalysis>(`/threat-models/${threatModelId}/threats/`)
      : skipToken,
    staleTime: 30_000,
  })
}

function codes(requirements: LeftRequirement[]) {
  return requirements.map((requirement) => requirement.code).join(', ')
}

/** What a triage or a delete did, or did not do, to the threat's requirement. */
export function announceRequirements(outcome: TriageOutcome) {
  if (outcome.requirementSaved) {
    toast.success(i18n.t('threat-models:threats.requirementWasAddedForThisThreat', { code: outcome.requirementSaved.code }))
  }
  if (outcome.requirementsClosed?.length) {
    toast.info(i18n.t('threat-models:threats.isClosedReopenItIfIt', { codes: codes(outcome.requirementsClosed) }))
  }
  if (outcome.requirementsLeftOpen?.length) {
    toast.info(i18n.t('threat-models:threats.staysOpenCloseItIfNobody', { codes: codes(outcome.requirementsLeftOpen) }))
  }
}

export function useCreateThreat() {
  const { t } = useTranslation('threat-models')
  return useThreatMutation((data: CreateThreatInput) => api.post<Threat>('/threats/', data), (threat) => {
    if (threat.requirement) {
      toast.success(t('useCreateThreat.requirementWasAddedForThisThreat', { code: threat.requirement.code }))
    }
  })
}

export function useAddFromLibrary(threatModelId: string) {
  return useThreatMutation((picks: LibraryPick[]) =>
    api.post<Threat[]>('/threats/add_from_library/', { threatModel: Number(threatModelId), picks })
  )
}

export function useUpdateThreat() {
  return useThreatMutation(
    ({ id, data }: { id: number; data: ThreatInput }) =>
      api.patch<Threat & TriageOutcome>(`/threats/${id}/`, data),
    announceRequirements
  )
}

export function useDeleteThreat() {
  return useThreatMutation(
    (id: number) => api.delete<TriageOutcome>(`/threats/${id}/`),
    announceRequirements
  )
}

export function useReorderThreats() {
  return useThreatMutation(({ orderedIds, target }: { orderedIds: number[]; target?: TargetRef }) =>
    api.post<void>('/threats/reorder/', {
      orderedIds,
      ...(target && { targetType: target.type, targetId: target.id }),
    })
  )
}

// ---------------------------------------------------------------------------
// Library suggestions
// ---------------------------------------------------------------------------

export function useSuggestedThreats(threatModelId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: threatKeys.suggestions(threatModelId ?? ''),
    queryFn:
      threatModelId && enabled
        ? () => api.get<Suggestions>(`/threats/suggested/?threat_model=${threatModelId}`)
        : skipToken,
    staleTime: 30_000,
  })
}

/** All threats of the item's packs, whatever they are suggested for. */
export function useThreatLibrary(threatModelId: string, search: string) {
  return useQuery({
    queryKey: threatKeys.library(threatModelId, search),
    queryFn: search
      ? () =>
          api.get<LibraryThreat[]>(
            `/threat-library/?threat_model=${threatModelId}&search=${encodeURIComponent(search)}`
          )
      : skipToken,
  })
}

/** The categories to pick from: those of the item's packs, each once. */
export function useThreatTaxonomies(threatModelId: string) {
  return useQuery({
    queryKey: ['taxonomy-entries', threatModelId],
    queryFn: () => api.get<TaxonomyEntry[]>(`/taxonomy-entries/?threat_model=${threatModelId}`),
    staleTime: 5 * 60_000,
  })
}

export function useSuggestedControls(threatId: number | null) {
  return useQuery({
    queryKey: threatKeys.suggestedControls(threatId ?? 0),
    queryFn: threatId
      ? () => api.get<SuggestedControl[]>(`/threats/${threatId}/suggested_controls/`)
      : skipToken,
  })
}

export function useCountermeasureLibrary(threatModelId: string, search: string) {
  return useQuery({
    queryKey: ['countermeasure-library', threatModelId, search],
    queryFn: search
      ? () =>
          api.get<LibraryCountermeasure[]>(
            `/countermeasure-library/?threat_model=${threatModelId}&search=${encodeURIComponent(search)}`
          )
      : skipToken,
  })
}

export function useDismissedSuggestions(threatModelId: string) {
  return useQuery({
    queryKey: threatKeys.dismissed(threatModelId),
    queryFn: () => api.get<DismissedSuggestion[]>(`/dismissed-suggestions/?threat_model=${threatModelId}`),
  })
}

type Dismissal =
  | { component: number; threatLibrary: number }
  | { flow: number; threatLibrary: number }
  | { threat: number; countermeasureLibrary: number }

/** "Not relevant" */
export function useDismissSuggestion() {
  return useThreatMutation((dismissal: Dismissal) =>
    api.post<DismissedSuggestion>('/dismissed-suggestions/', dismissal)
  )
}

export function useBringBackSuggestion() {
  return useThreatMutation((id: number) => api.delete<void>(`/dismissed-suggestions/${id}/`))
}

// ---------------------------------------------------------------------------
// Controls on a threat
// ---------------------------------------------------------------------------

export function useLinkControl() {
  return useThreatMutation((data: LinkControlInput) =>
    api.post<ThreatControlLink & { controlCreated: boolean }>('/threat-control-links/', data)
  )
}

export function useUpdateControlLink() {
  return useThreatMutation(
    ({ id, ...data }: { id: number; targets: TargetRef[] }) =>
      api.patch<ThreatControlLink>(`/threat-control-links/${id}/`, data)
  )
}

/** Asks why the control would stay. Empty when nothing else needs it. */
export function useControlRemoval() {
  return useMutation({
    mutationFn: (id: number) =>
      api.get<{ staysBecause: string }>(`/threat-control-links/${id}/removal/`),
  })
}

/** Takes a control off a threat, and deletes it when asked and nothing else needs it. */
export function useRemoveControl() {
  return useThreatMutation(({ id, deleteControl }: { id: number; deleteControl: boolean }) =>
    api.delete<{ controlDeleted: boolean; staysBecause: string }>(
      `/threat-control-links/${id}/?delete_control=${deleteControl}`
    )
  )
}
