/**
 * API hooks for Library Packs.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type {
  LibraryPack,
  LibraryPackListItem,
  PackLink,
  PackToApply,
  RemovalCheck,
  ValidationResult,
  WaitingFramework,
} from '@/features/libraries/types/packs'

// Query keys
export const packKeys = {
  all: ['packs'] as const,
  list: ['packs', 'list'] as const,
  detail: (id: number) => ['packs', 'detail', id] as const,
  preview: (id: number) => ['packs', 'preview', id] as const,
  previewFromSource: (packPath: string) => ['packs', 'preview-source', packPath] as const,
  availableFromSource: ['packs', 'available-from-source'] as const,
}

// Types for source-based pack operations
export interface SourcePackInfo {
  slug: string
  name: string
  description: string
  version: string
  packType: string
  author: string
  path: string
  relativePath: string
  /** This very version is imported. */
  isInDatabase: boolean
  /** Newest first. */
  importedVersions: string[]
  /** Another version is imported, and this one is newer. */
  isNewer: boolean
  componentCount: number
  threatCount: number
  countermeasureCount: number
  taxonomyCount: number
  /** Entries across the pack's taxonomies, e.g. 116 for CWE. Optional: older servers omit it. */
  taxonomyEntryCount?: number
  frameworkCount?: number
  /** Requirements across the pack's requirement sets, e.g. 28 for CRA. */
  requirementCount?: number
  /** Diagram templates in the pack. */
  templateCount?: number
  /** Packs it needs. Importing it brings in the missing ones. */
  dependsOn: PackLink[]
  /** Taxonomies and requirement packs it links to: a choice, now or later. */
  linksTo: PackLink[]
  /** "bundled": on this server's disk. "catalog": from the pack library. Optional: older backends omit it. */
  source?: 'bundled' | 'catalog'
  /** A small demo pack bundled with the app, decided by the server from the slug. Optional: older backends omit it. */
  isDemo?: boolean
}

export interface AvailablePacksResponse {
  packs: SourcePackInfo[]
  total: number
  inDatabase: number
  /** False when the server has the pack catalog turned off. */
  catalogEnabled?: boolean
  /** False when the catalog could not be fetched. */
  catalogAvailable?: boolean
  /** The library-packs release listed, for example v2026.11.26.1. */
  catalogRelease?: string
  /** "precogly/library-packs", or the host of a self-hosted catalog. */
  catalogSourceName?: string
  /** The release page on GitHub; empty for a self-hosted catalog. */
  catalogReleaseUrl?: string
  /** The packs/ folder at that release on GitHub; empty for a self-hosted catalog. */
  catalogPacksUrl?: string
}

export interface ImportResult {
  success: boolean
  packSlug: string
  packName: string
  version: string
  message: string
  componentsCreated: number
  threatsCreated: number
  countermeasuresCreated: number
  templatesCreated: number
  taxonomiesCreated: number
  errors: string[]
  warnings: string[]
  /** Dependencies imported first, in order, by this request. */
  dependenciesImported?: string[]
  /** Requirement sets the imported pack links to that are not imported yet. */
  waitingFrameworks?: WaitingFramework[]
  packId: number | null
  /** This pack and those chosen with it. Nothing uses them until they are set on an item. */
  toApply: PackToApply[]
}

export interface UploadPreview {
  validation: ValidationResult
  preview: PackPreviewResponse
  dependenciesToImport: string[]
  linksTo: PackLink[]
}

/**
 * The body of a failed import that brought in dependencies first (HTTP 400
 * when a dependency did not validate, 502 when a download failed).
 */
export interface ImportFailureBody {
  error?: string
  /** The dependency that failed; empty when the requested pack itself failed to download. */
  failedDependency?: string
  dependenciesImported?: string[]
  /** Dependencies still waiting, then the requested pack. */
  notImported?: string[]
  validation?: ValidationResult
}

// Types for pack preview
export interface PackPreviewComponent {
  slug: string
  name: string
  category: string
  componentType: string
  description: string
}

export interface PackPreviewThreat {
  slug: string
  name: string
  taxonomyEntries: Array<{ taxonomySlug: string; externalId: string; title: string }>
  description: string
}

export interface PackPreviewCountermeasure {
  slug: string
  name: string
  category: string
  description: string
}

export interface PackPreviewRequirement {
  sectionCode: string
  name: string
  description: string
  frameworkName: string
}

export interface PackPreviewTaxonomyEntry {
  externalId: string
  title: string
  description: string
}

export interface PackPreviewTaxonomy {
  slug: string
  name: string
  version: string
  description: string
  entryCount: number
  entries: PackPreviewTaxonomyEntry[]
}

export interface PackPreviewResponse {
  pack: {
    slug: string
    name: string
    description: string
    version: string
    packType: string
    author: string
  }
  components: PackPreviewComponent[]
  threats: PackPreviewThreat[]
  countermeasures: PackPreviewCountermeasure[]
  requirements: PackPreviewRequirement[]
  taxonomies: PackPreviewTaxonomy[]
}

// Query Hooks

/** Every imported version of every pack. */
export function usePacks() {
  return useQuery({
    queryKey: packKeys.list,
    queryFn: () => api.get<LibraryPackListItem[]>('/packs/'),
  })
}

export function usePack(id: number | null) {
  return useQuery({
    queryKey: packKeys.detail(id!),
    queryFn: () => api.get<LibraryPack>(`/packs/${id}/`),
    enabled: id !== null,
  })
}

// =============================================================================
// Source-based pack operations (reading from libraries folder)
// =============================================================================

/**
 * Fetch packs available from the libraries folder (source files).
 * These are packs that exist in the libraries/packs directory,
 * which may or may not be imported into the database yet.
 */
export function useAvailablePacksFromSource() {
  return useQuery({
    queryKey: packKeys.availableFromSource,
    queryFn: () => api.get<AvailablePacksResponse>('/packs/available_from_source/'),
  })
}

/**
 * Import a bundled or catalog pack by slug. The server first imports the packs
 * it needs and those in `alsoImport`, out of the ones it links to.
 */
export function useImportSinglePack() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      slug,
      alsoImport,
      skipValidation = false,
    }: {
      slug: string
      alsoImport: string[]
      skipValidation?: boolean
    }) =>
      api.post<ImportResult>('/packs/import_single/', {
        slug,
        alsoImport,
        skipValidation,
      }),
    // onSettled, not onSuccess: a failed import may still have imported some
    // dependencies, and the lists have to show them.
    onSettled: () => queryClient.invalidateQueries(),
  })
}

// =============================================================================
// Pack Validation
// =============================================================================

/**
 * Validate a pack's YAML references without importing (dry-run).
 */
export function useValidatePack() {
  return useMutation({
    mutationFn: ({ slug }: { slug: string }) =>
      api.post<ValidationResult>('/packs/validate/', { slug }),
  })
}

// =============================================================================
// Pack Preview Hooks
// =============================================================================

/**
 * Fetch full pack contents for preview (database packs).
 */
export function usePackPreview(id: number | null) {
  return useQuery({
    queryKey: packKeys.preview(id!),
    queryFn: () => api.get<PackPreviewResponse>(`/packs/${id}/preview/`),
    enabled: id !== null,
  })
}

/**
 * Fetch full pack contents for preview (source packs by path).
 */
export function useSourcePackPreview(packPath: string | null) {
  return useQuery({
    queryKey: packKeys.previewFromSource(packPath!),
    queryFn: () =>
      api.get<PackPreviewResponse>(
        `/packs/preview_from_source/?path=${encodeURIComponent(packPath!)}`
      ),
    enabled: packPath !== null,
  })
}

// =============================================================================
// Removing a version
// =============================================================================

/** What removing a version would delete, and what still uses it. */
export function useRemovalCheck(packId: number) {
  return useQuery({
    queryKey: ['pack-removal', packId],
    queryFn: () => api.delete<RemovalCheck>(`/packs/${packId}/unimport/?dry_run=true`),
    gcTime: 0,
  })
}

export function useRemovePackVersion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (packId: number) => api.delete<RemovalCheck>(`/packs/${packId}/unimport/`),
    onSuccess: (_, packId) => {
      // Asking again about the removed version would only answer 404.
      queryClient.removeQueries({ queryKey: packKeys.detail(packId) })
      queryClient.removeQueries({ queryKey: packKeys.preview(packId) })
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'pack-removal',
      })
    },
  })
}

// =============================================================================
// Upload
// =============================================================================

export function usePreviewUpload() {
  return useMutation({
    mutationFn: (file: File) =>
      api.uploadFile<UploadPreview>('/packs/upload/', file, undefined, 'file'),
  })
}

export function useImportUpload() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      file,
      acceptWarnings,
      alsoImport,
    }: {
      file: File
      acceptWarnings: boolean
      alsoImport: string[]
    }) =>
      api.uploadFile<ImportResult>(
        '/packs/upload/',
        file,
        { confirm: 'true', accept_warnings: String(acceptWarnings), also_import: alsoImport },
        'file'
      ),
    onSettled: () => queryClient.invalidateQueries(),
  })
}
