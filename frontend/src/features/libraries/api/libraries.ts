/**
 * API hooks for library items.
 */

import { useQuery } from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import type {
  ComponentLibrary,
  ThreatLibrary,
  CountermeasureLibrary,
  DFDTemplate,
} from '@/features/libraries/types/libraries'
import type { TaxonomyEntry } from '@/types/domain'

// Query keys
export const libraryKeys = {
  components: ['component-libraries'] as const,
  threats: ['threat-libraries'] as const,
  countermeasures: ['countermeasure-libraries'] as const,
  templates: ['dfd-templates'] as const,
  taxonomyEntries: ['taxonomy-entries'] as const,
}

/**
 * Fetch component libraries.
 */
export function useComponentLibraries() {
  return useQuery({
    queryKey: libraryKeys.components,
    queryFn: async () => {
      const response = await api.get<{ results: ComponentLibrary[] } | ComponentLibrary[]>(
        '/component-library/'
      )
      return Array.isArray(response) ? response : response.results
    },
  })
}

/**
 * Fetch threat libraries.
 */
export function useThreatLibraries() {
  return useQuery({
    queryKey: libraryKeys.threats,
    queryFn: async () => {
      const response = await api.get<{ results: ThreatLibrary[] } | ThreatLibrary[]>(
        '/threat-library/'
      )
      return Array.isArray(response) ? response : response.results
    },
  })
}

/**
 * Fetch countermeasure libraries.
 */
export function useCountermeasureLibraries() {
  return useQuery({
    queryKey: libraryKeys.countermeasures,
    queryFn: async () => {
      const response = await api.get<{ results: CountermeasureLibrary[] } | CountermeasureLibrary[]>(
        '/countermeasure-library/'
      )
      return Array.isArray(response) ? response : response.results
    },
  })
}

/**
 * Fetch DFD templates, optionally filtered by a threat model's connected packs.
 */
export function useDFDTemplates(threatModelId?: string) {
  return useQuery({
    queryKey: [...libraryKeys.templates, threatModelId],
    queryFn: async () => {
      const params = threatModelId ? `?threat_model=${threatModelId}` : ''
      const response = await api.get<{ results: DFDTemplate[] } | DFDTemplate[]>(
        `/dfd-templates/${params}`
      )
      return Array.isArray(response) ? response : response.results
    },
  })
}

/** The templates of one pack version. The list is paged and has no pack filter. */
export function usePackTemplates(packId: number) {
  return useQuery({
    queryKey: [...libraryKeys.templates, 'all'],
    queryFn: async () => {
      const templates: DFDTemplate[] = []
      for (let page = 1; ; page++) {
        const response = await getPage<DFDTemplate>('/dfd-templates/', { page, pageSize: 100 })
        templates.push(...response.results)
        if (!response.next) return templates
      }
    },
    select: (templates) => templates.filter((template) => template.sourcePack === packId),
  })
}

/**
 * Fetch taxonomy entries.
 */
export function useTaxonomyEntries() {
  return useQuery({
    queryKey: libraryKeys.taxonomyEntries,
    queryFn: async () => {
      const response = await api.get<{ results: TaxonomyEntry[] } | TaxonomyEntry[]>(
        '/taxonomy-entries/'
      )
      return Array.isArray(response) ? response : response.results
    },
  })
}

// Types for resolved template
export interface ResolutionResult {
  nodeId: string
  componentRef: string
  resolved: boolean
  componentLibraryId?: number
  componentLibraryName?: string
  error?: string
}

export interface ResolvedTemplate {
  id: number
  name: string
  description: string
  category: string
  diagramType: string
  canvasData: {
    nodes: unknown[]
    edges: unknown[]
  }
  sourcePackId: number | null
  sourcePackName: string | null
  resolutionResults: ResolutionResult[]
  allResolved: boolean
}

/**
 * Fetch a DFD template with resolved component_refs.
 *
 * This resolves component_ref values in template nodes to actual
 * component_library_id values that can be used when inserting the template.
 */
export async function fetchResolvedTemplate(templateId: number): Promise<ResolvedTemplate> {
  return api.get<ResolvedTemplate>(`/dfd-templates/${templateId}/resolved/`)
}
