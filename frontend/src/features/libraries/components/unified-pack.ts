import type { PackContentSummary, PackLink } from '@/features/libraries/types/packs'

// Unified pack type that can represent both source and database packs
export interface UnifiedPack {
  slug: string
  name: string
  description: string
  version: string
  packType: string
  relativePath: string
  componentCount: number
  threatCount: number
  countermeasureCount: number
  taxonomyCount: number
  taxonomyEntryCount: number
  frameworkCount: number
  requirementCount: number
  templateCount: number
  /** This very version is imported. */
  isInDatabase: boolean
  /** Some version is imported. */
  isImported: boolean
  /** Newest first. */
  importedVersions: string[]
  /** Another version is imported, and this one is newer. */
  isNewer: boolean
  /** The row to preview from: this version, when it is imported. */
  databaseId: number | null
  dependsOn: PackLink[]
  linksTo: PackLink[]
  /** Where the pack's files come from. A database-only pack (imported earlier,
   * offered by neither source now) has none. */
  source?: 'bundled' | 'catalog'
  /** A small demo pack bundled with the app. The server decides, from the slug. */
  isDemo: boolean
}

export function countsOf(pack: UnifiedPack): PackContentSummary {
  return {
    components: pack.componentCount,
    threats: pack.threatCount,
    countermeasures: pack.countermeasureCount,
    templates: pack.templateCount,
    frameworks: pack.frameworkCount,
    requirements: pack.requirementCount,
    taxonomies: pack.taxonomyCount,
    taxonomyEntries: pack.taxonomyEntryCount,
  }
}
