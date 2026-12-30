/**
 * Type definitions for library items.
 */

import i18n from '@/i18n'
import type { TaxonomyEntry } from '@/types/domain'
import type { Severity } from '@/types/severity'

export type ComponentCategory =
  | 'process'
  | 'datastore'
  | 'external_human_actor'
  | 'external_system_actor'

export const COMPONENT_CATEGORY_LABELS: Record<ComponentCategory, string> = {
  get process() {
    return i18n.t('libraries:componentCategoryLabels.process')
  },
  get datastore() {
    return i18n.t('libraries:componentCategoryLabels.datastore')
  },
  get external_human_actor() {
    return i18n.t('libraries:componentCategoryLabels.externalHumanActor')
  },
  get external_system_actor() {
    return i18n.t('libraries:componentCategoryLabels.externalSystemActor')
  },
}

/** CycloneDX asset types. backend/apps/systems/crossing.py */
export const COMPONENT_KINDS = [
  'actor', 'agent', 'api', 'broker', 'cache', 'component', 'container', 'data', 'data-store',
  'device', 'endpoint', 'function', 'gateway', 'infrastructure', 'interface', 'model', 'module',
  'network', 'process', 'queue', 'resource', 'service', 'stream', 'subsystem', 'system', 'tool',
] as const

export type ControlCategory =
  | 'preventive'
  | 'detective'
  | 'corrective'
  | 'compensating'
  | 'deterrent'
  | 'recovery'

export const CONTROL_CATEGORY_LABELS: Record<ControlCategory, string> = {
  get preventive() {
    return i18n.t('libraries:controlCategoryLabels.preventive')
  },
  get detective() {
    return i18n.t('libraries:controlCategoryLabels.detective')
  },
  get corrective() {
    return i18n.t('libraries:controlCategoryLabels.corrective')
  },
  get compensating() {
    return i18n.t('libraries:controlCategoryLabels.compensating')
  },
  get deterrent() {
    return i18n.t('libraries:controlCategoryLabels.deterrent')
  },
  get recovery() {
    return i18n.t('libraries:controlCategoryLabels.recovery')
  },
}

export interface ComponentLibrary {
  id: number
  slug: string
  name: string
  category: ComponentCategory
  kind: string
  effectiveKind: string
  componentType: string
  provider: string
  iconSvg: string
  sourcePack: number
  sourcePackName: string
  sourcePackSlug: string
  createdAt: string
  updatedAt: string
}

/** What the threat and countermeasure library lists share. */
interface LibraryEntry {
  id: number
  /** pack/entry: the same entry in every version of its pack. */
  key: string
  slug: string
  name: string
  description: string
  sourcePack: number
  sourcePackName: string
  sourcePackSlug: string
  sourcePackVersion: string
}

export interface ThreatLibrary extends LibraryEntry {
  taxonomyEntries: TaxonomyEntry[]
}

export interface CountermeasureLibrary extends LibraryEntry {
  category: ControlCategory | ''
  satisfies: Array<{ id: number; framework: string; sectionCode: string }>
}

export interface DFDTemplate {
  id: number
  name: string
  description?: string
  category: string
  diagramType: string
  canvasData?: Record<string, unknown>
  organization?: number
  sourcePack?: number
  sourcePackName?: string
  sourcePackSlug?: string
  createdAt: string
  updatedAt: string
}

export interface ExternalTaxonomy {
  id: number
  slug: string
  name: string
  description: string
  sourceUrl: string
  version: string
  sourcePack?: number
  entryCount: number
}

// Entries added by hand. backend/apps/packs/serializers.py

export interface ByHandComponent {
  id: number
  slug: string
  name: string
  description: string
  category: ComponentCategory
  kind: string
  componentType: string
  provider: string
}

export interface ByHandThreat {
  id: number
  slug: string
  name: string
  description: string
  components: number[]
  taxonomyEntries: number[]
  defaultLevel: Severity
}

export interface ByHandCountermeasure {
  id: number
  slug: string
  name: string
  description: string
  category: ControlCategory | ''
  threats: number[]
  requirements: number[]
}

export interface ByHandRequirement {
  id: number
  sectionCode: string
  name: string
  description: string
  countermeasures: number[]
  frameworkIsSet: boolean
}
