/**
 * API hooks for threat models and the rows nested under them: blueprints,
 * assumptions, use cases, relationships and the CycloneDX TM-BOM import.
 * Versions, sign-off and export are in ./versions.
 */

import { useQuery, useMutation, useQueryClient, skipToken, type QueryClient } from '@tanstack/react-query'
import type {
  ThreatModel,
  CreateThreatModelInput,
  Blueprint,
  CreateBlueprintInput,
  UpdateBlueprintInput,
  BlueprintDeletePreview,
  Assumption,
  CreateAssumptionInput,
  UpdateAssumptionInput,
  BusinessObjective,
  ModelOverview,
  ModelRelationType,
  UseCase,
  UseCaseInput,
  AbuseCase,
  AbuseCaseInput,
  RelatedModel,
} from '@/features/threat-models/types/core'
import { api } from '@/lib/api'
import { portfolioKeys } from '@/features/portfolio/api/portfolio'
import { deleteWithWarnings } from './delete-warnings'

// Query keys
export const threatModelKeys = {
  all: ['threat-models'] as const,
  detail: (id: string) => [...threatModelKeys.all, id] as const,
  blueprints: (id: string) => ['threat-model-blueprints', id] as const,
  blueprintDeletePreview: (id: string, blueprintId: number) =>
    ['threat-model-blueprint-delete-preview', id, blueprintId] as const,
  assumptions: (id: string, blueprintId?: number) => ['threat-model-assumptions', id, blueprintId ?? 'all'] as const,
  overview: (id: string) => [...threatModelKeys.all, id, 'overview'] as const,
  versions: (id: string) => [...threatModelKeys.all, id, 'versions'] as const,
  useCases: (id: string) => ['threat-model-use-cases', id] as const,
  abuseCases: (id: string) => ['threat-model-abuse-cases', id] as const,
}

/** Sign-off, figures and the Portfolio rows can all move with any change. */
export function invalidateModels(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: threatModelKeys.all })
  queryClient.invalidateQueries({ queryKey: portfolioKeys.all })
}

// Query Hooks

/** Every model the person can read, or those of one portfolio item. */
export function useThreatModels(portfolioItemId?: number, { includeRetired = false } = {}) {
  return useQuery({
    queryKey: ['threat-models', { portfolioItemId, includeRetired }],
    queryFn: async () => {
      const query = new URLSearchParams()
      // Query strings are not renamed on the way out.
      if (portfolioItemId) query.set('portfolio_item', String(portfolioItemId))
      if (includeRetired) query.set('include_retired', 'true')
      const url = query.size > 0 ? `/threat-models/?${query}` : '/threat-models/'
      const response = await api.get<{ results: ThreatModel[] } | ThreatModel[]>(url)
      return Array.isArray(response) ? response : response.results
    },
  })
}

export function useThreatModel(id: string) {
  return useQuery({
    queryKey: threatModelKeys.detail(id),
    queryFn: () => api.get<ThreatModel>(`/threat-models/${id}/`),
    enabled: !!id,
  })
}

export function useModelOverview(id: string) {
  return useQuery({
    queryKey: threatModelKeys.overview(id),
    queryFn: () => api.get<ModelOverview>(`/threat-models/${id}/overview/`),
    // Threats are edited on another tab.
    staleTime: 0,
  })
}

// Mutation Hooks
export function useCreateThreatModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: CreateThreatModelInput) =>
      api.post<ThreatModel>('/threat-models/', input),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useUpdateThreatModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<ThreatModel> }) =>
      api.patch<ThreatModel>(`/threat-models/${id}/`, data),
    onSuccess: () => invalidateModels(queryClient),
  })
}

/** A requirement a deleted or retired model leaves for a person to close. */
export interface LeftRequirement {
  id: number
  code: string
  name: string
  status: string
  suggestedReason: string
}

export interface LeftOpenResponse {
  requirementsLeftOpen: LeftRequirement[]
}

/** `newMain` picks the next main model when the main one of several goes. */
export function useDeleteThreatModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (target: string | { id: string; newMain?: number }) => {
      const { id, newMain } = typeof target === 'string' ? { id: target, newMain: undefined } : target
      return api.delete<LeftOpenResponse>(
        `/threat-models/${id}/${newMain ? `?new_main=${newMain}` : ''}`
      )
    },
    onSuccess: () => {
      invalidateModels(queryClient)
      queryClient.invalidateQueries({ queryKey: ['diagrams'] })
    },
  })
}

export function useRetireThreatModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, newMain }: { id: string; newMain?: number }) =>
      api.post<LeftOpenResponse>(`/threat-models/${id}/retire/`, newMain ? { newMain } : {}),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useBringBackThreatModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => api.post(`/threat-models/${id}/bring-back/`),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export interface DeletePreviewResponse {
  threatModel: { id: number; name: string }
  /** False once a version is signed, except for an Admin. Others only retire it. */
  canBeDeleted: boolean
  signedVersions: number
  diagrams: string[]
  components: number
  flows: number
  threats: number
  controlsThatStay: number
  newMainChoices: Array<{ id: number; name: string }>
}

export function useDeletePreview(id: string | null) {
  return useQuery({
    queryKey: ['threat-model-delete-preview', id],
    queryFn: () => api.get<DeletePreviewResponse>(`/threat-models/${id}/delete_preview/`),
    enabled: !!id,
    staleTime: 0,
  })
}

// DFD Delete Preview and Delete Hooks

export interface DFDDeletePreviewOrphanedComponent {
  id: number
  name: string
  libraryName: string | null
}

export interface DFDDeletePreviewResponse {
  dfd: {
    id: string
    name: string
    nodeCount: number
    componentCount: number
  }
  affectedThreatModels: Array<{ id: string; name: string }>
  orphanedComponents: DFDDeletePreviewOrphanedComponent[]
  orphanedComponentCount: number
}

export function useDFDDeletePreview(dfdId: string | null) {
  return useQuery({
    queryKey: ['dfd-delete-preview', dfdId],
    queryFn: () => api.get<DFDDeletePreviewResponse>(`/diagrams/${dfdId}/delete_preview/`),
    enabled: !!dfdId,
  })
}

export interface DeleteDFDOptions {
  dfdId: string
  deleteOrphanedComponents?: boolean
}

export function useDeleteDFD() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ dfdId, deleteOrphanedComponents = false }: DeleteDFDOptions) => {
      const params = deleteOrphanedComponents ? '?delete_orphaned_components=true' : ''
      return api.delete<{ status: string; orphanedComponentsDeleted: number }>(
        `/diagrams/${dfdId}/${params}`
      )
    },
    onSuccess: () => {
      // Invalidate all related queries
      queryClient.invalidateQueries({ queryKey: ['diagrams'] })
      invalidateModels(queryClient)
      // Invalidate components and threats (orphaned component deletion changes these)
      queryClient.invalidateQueries({ queryKey: ['components'] })
      queryClient.invalidateQueries({ queryKey: ['threat-model-threats'] })
      // Deleting orphaned components can remove ones that use cases and abuse cases link to.
      // The hook has no model id, so invalidate the use case and abuse case lists of every model.
      queryClient.invalidateQueries({ queryKey: ['threat-model-use-cases'] })
      queryClient.invalidateQueries({ queryKey: ['threat-model-abuse-cases'] })
    },
  })
}

// ============================================
// Related models: relationType worded from this model's side
// ============================================

/** 200 `{status, created, relationship}`; 400 `{error}` on a loop or a self link. */
export interface AddReferencedModelResponse {
  status: string
  created: boolean
  relationship: RelatedModel
}

interface ReferencedModelInput {
  threatModelId: string
  targetModelId: number
  relationType: ModelRelationType
}

export function useAddReferencedModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ threatModelId, targetModelId, relationType }: ReferencedModelInput) =>
      api.post<AddReferencedModelResponse>(`/threat-models/${threatModelId}/add_referenced_model/`, {
        targetModelId,
        relationType,
      }),
    onSuccess: () => invalidateModels(queryClient),
  })
}

export function useRemoveReferencedModel() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ threatModelId, targetModelId, relationType }: ReferencedModelInput) =>
      api.post(`/threat-models/${threatModelId}/remove_referenced_model/`, { targetModelId, relationType }),
    onSuccess: () => invalidateModels(queryClient),
  })
}

// ============================================
// Blueprints: /threat-models/{id}/blueprints/ (plan 4.9, J2)
// ============================================

export function useBlueprints(threatModelId: string | null | undefined) {
  return useQuery({
    queryKey: threatModelKeys.blueprints(threatModelId ?? ''),
    queryFn: threatModelId
      ? () => api.get<Blueprint[]>(`/threat-models/${threatModelId}/blueprints/`)
      : skipToken,
  })
}

function invalidateBlueprints(queryClient: ReturnType<typeof useQueryClient>, threatModelId: string) {
  queryClient.invalidateQueries({ queryKey: threatModelKeys.blueprints(threatModelId) })
  invalidateModels(queryClient)
}

export function useCreateBlueprint(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateBlueprintInput) =>
      api.post<Blueprint>(`/threat-models/${threatModelId}/blueprints/`, data),
    onSuccess: () => invalidateBlueprints(queryClient, threatModelId),
  })
}

export function useUpdateBlueprint(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ blueprintId, data }: { blueprintId: number; data: UpdateBlueprintInput }) =>
      api.patch<Blueprint>(`/threat-models/${threatModelId}/blueprints/${blueprintId}/`, data),
    onSuccess: () => invalidateBlueprints(queryClient, threatModelId),
  })
}

/** What deleting a blueprint removes; `isLast` means the delete is refused. */
export function useBlueprintDeletePreview(threatModelId: string | null | undefined, blueprintId: number | null) {
  return useQuery({
    queryKey: threatModelKeys.blueprintDeletePreview(threatModelId ?? '', blueprintId ?? -1),
    queryFn:
      threatModelId && blueprintId !== null
        ? () =>
            api.get<BlueprintDeletePreview>(
              `/threat-models/${threatModelId}/blueprints/${blueprintId}/delete_preview/`
            )
        : skipToken,
  })
}

export function useDeleteBlueprint(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (blueprintId: number) =>
      deleteWithWarnings(`/threat-models/${threatModelId}/blueprints/${blueprintId}/`),
    onSuccess: () => {
      invalidateBlueprints(queryClient, threatModelId)
      queryClient.invalidateQueries({ queryKey: ['threat-model-threats'] })
      queryClient.invalidateQueries({ queryKey: ['diagrams'] })
      queryClient.invalidateQueries({ queryKey: ['components'] })
      // Use cases and abuse cases may link the blueprint's components and flows.
      invalidateUseCaseReaders(queryClient, threatModelId)
    },
  })
}

// ============================================
// Assumptions: /threat-models/{id}/assumptions/ (rows, plan step 9)
// ============================================

export function useAssumptions(threatModelId: string | null | undefined, blueprintId?: number) {
  return useQuery({
    queryKey: threatModelKeys.assumptions(threatModelId ?? '', blueprintId),
    queryFn: threatModelId
      ? async () => {
          const query = blueprintId !== undefined ? `?blueprint=${blueprintId}` : ''
          const response = await api.get<{ results: Assumption[] } | Assumption[]>(
            `/threat-models/${threatModelId}/assumptions/${query}`
          )
          return Array.isArray(response) ? response : response.results
        }
      : skipToken,
  })
}

function invalidateAssumptions(queryClient: ReturnType<typeof useQueryClient>, threatModelId: string) {
  queryClient.invalidateQueries({ queryKey: ['threat-model-assumptions', threatModelId] })
  invalidateModels(queryClient)
}

export function useCreateAssumption(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: CreateAssumptionInput) =>
      api.post<Assumption>(`/threat-models/${threatModelId}/assumptions/`, data),
    onSuccess: () => invalidateAssumptions(queryClient, threatModelId),
  })
}

export function useUpdateAssumption(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ assumptionId, data }: { assumptionId: number; data: UpdateAssumptionInput }) =>
      api.patch<Assumption>(`/threat-models/${threatModelId}/assumptions/${assumptionId}/`, data),
    onSuccess: () => invalidateAssumptions(queryClient, threatModelId),
  })
}

export function useDeleteAssumption(threatModelId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (assumptionId: number) =>
      api.delete(`/threat-models/${threatModelId}/assumptions/${assumptionId}/`),
    onSuccess: () => invalidateAssumptions(queryClient, threatModelId),
  })
}

// ============================================
// Business objectives belong to the portfolio item: read here, edited there
// ============================================

/** The objectives of the model's item and of the items above it. */
export function useBusinessObjectives(threatModelId: string | null | undefined) {
  const { data: threatModel } = useThreatModel(threatModelId ?? '')
  const portfolioItemId = threatModel?.portfolioItem
  return useQuery({
    queryKey: ['business-objectives', portfolioItemId],
    queryFn: portfolioItemId
      ? () => api.get<BusinessObjective[]>(`/business-objectives/?portfolio_item=${portfolioItemId}`)
      : skipToken,
  })
}

// ============================================
// Use cases and abuse cases: /threat-models/{id}/use-cases/ and /abuse-cases/
// (major-changes/editable-use-cases.md)
// ============================================

/**
 * Use cases, abuse cases and threats are read together (counts, the "By use
 * case" view, a threat's "From abuse cases"), so every write invalidates all
 * three, plus the model (any edit moves its sign-off state).
 */
export function invalidateUseCaseReaders(
  queryClient: ReturnType<typeof useQueryClient>,
  threatModelId: string
) {
  queryClient.invalidateQueries({ queryKey: threatModelKeys.useCases(threatModelId) })
  queryClient.invalidateQueries({ queryKey: threatModelKeys.abuseCases(threatModelId) })
  queryClient.invalidateQueries({ queryKey: ['threats'] })
  queryClient.invalidateQueries({ queryKey: ['threat-model-threats'] })
  invalidateModels(queryClient)
}

export function useUseCases(threatModelId: string | null | undefined) {
  return useQuery({
    queryKey: threatModelKeys.useCases(threatModelId ?? ''),
    queryFn: threatModelId
      ? () => api.get<UseCase[]>(`/threat-models/${threatModelId}/use-cases/`)
      : skipToken,
  })
}

export function useCreateUseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: UseCaseInput) =>
      api.post<UseCase>(`/threat-models/${threatModelId}/use-cases/`, data),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useUpdateUseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ useCaseId, data }: { useCaseId: number; data: UseCaseInput }) =>
      api.patch<UseCase>(`/threat-models/${threatModelId}/use-cases/${useCaseId}/`, data),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useDeleteUseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (useCaseId: number) =>
      api.delete(`/threat-models/${threatModelId}/use-cases/${useCaseId}/`),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useAbuseCases(threatModelId: string | null | undefined) {
  return useQuery({
    queryKey: threatModelKeys.abuseCases(threatModelId ?? ''),
    queryFn: threatModelId
      ? () => api.get<AbuseCase[]>(`/threat-models/${threatModelId}/abuse-cases/`)
      : skipToken,
  })
}

export function useCreateAbuseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: AbuseCaseInput) =>
      api.post<AbuseCase>(`/threat-models/${threatModelId}/abuse-cases/`, data),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useUpdateAbuseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ abuseCaseId, data }: { abuseCaseId: number; data: AbuseCaseInput }) =>
      api.patch<AbuseCase>(`/threat-models/${threatModelId}/abuse-cases/${abuseCaseId}/`, data),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useDeleteAbuseCase(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (abuseCaseId: number) =>
      api.delete(`/threat-models/${threatModelId}/abuse-cases/${abuseCaseId}/`),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

/** Link one threat to an abuse case without resending the whole list (no stale-list race). */
export function useLinkAbuseCaseThreat(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ abuseCaseId, threatId }: { abuseCaseId: number; threatId: number }) =>
      api.post<AbuseCase>(`/threat-models/${threatModelId}/abuse-cases/${abuseCaseId}/link-threat/`, { threatId }),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

export function useUnlinkAbuseCaseThreat(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ abuseCaseId, threatId }: { abuseCaseId: number; threatId: number }) =>
      api.post<AbuseCase>(`/threat-models/${threatModelId}/abuse-cases/${abuseCaseId}/unlink-threat/`, { threatId }),
    onSuccess: () => invalidateUseCaseReaders(queryClient, threatModelId),
  })
}

// ============================================
// CycloneDX 2.0 TM-BOM import
// ============================================

/**
 * The counts the importer reports (`tmbom/importer/document.py` `count()`),
 * plus the warnings. Every count is optional: only sections the document had
 * are counted.
 */
export interface ImportSummary {
  threatModel?: number
  blueprints?: number
  zones?: number
  boundaries?: number
  components?: number
  systems?: number
  dataAssets?: number
  flows?: number
  diagrams?: number
  diagramsGenerated?: number
  outOfScopeItems?: number
  useCases?: number
  assumptions?: number
  businessObjectives?: number
  threatPersonas?: number
  threats?: number
  controls?: number
  risks?: number
  riskResponses?: number
  relationships?: number
  warnings: string[]
}

export interface ImportCycloneDxResponse {
  threatModel: { id: string; name: string }
  summary: ImportSummary
}

export function useImportCycloneDx() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ file, portfolioItemId }: { file: File; portfolioItemId: number }) =>
      api.uploadFile<ImportCycloneDxResponse>(
        '/threat-models/import/cyclonedx/',
        file,
        { portfolio_item: String(portfolioItemId) },
        'file'
      ),
    onSuccess: () => invalidateModels(queryClient),
  })
}
