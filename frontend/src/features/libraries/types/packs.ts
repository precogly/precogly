/** Library packs and what items use. backend/apps/packs/{serializers,views}.py */

import type { FrameworkKind } from '@/features/compliance/types/compliance'

export type PackType = 'technology' | 'threat' | 'countermeasure' | 'compliance' | 'template' | 'full' | 'taxonomy'

export type PackSource = 'catalog' | 'uploaded' | 'by-hand'

export interface PackContentSummary {
  components: number
  threats: number
  countermeasures: number
  templates: number
  taxonomies: number
  frameworks: number
}

/** A framework a pack has mappings for, not imported yet: the mappings are saved until it is. */
export interface WaitingFramework {
  frameworkSlug: string
  mappingCount: number
}

/** One imported version of a pack. */
export interface LibraryPackListItem {
  id: number
  slug: string
  name: string
  description: string
  /** Empty for the entries added by hand. */
  version: string
  source: PackSource
  packType: PackType
  author: string
  tags: string[]
  createdAt: string
  waitingFrameworks: WaitingFramework[]
  itemsUsing: number
  isNewest: boolean
  contentSummary: PackContentSummary
  asksWhereToApply: boolean
  taxonomyVersions: Array<{ name: string; version: string }>
}

export interface PackFramework {
  id: number
  slug: string
  name: string
  version: string
  kind: FrameworkKind
}

export interface LibraryPack extends LibraryPackListItem {
  dependencies: string[]
  frameworks: PackFramework[]
}

export interface PackFilters {
  category?: string
  search?: string
}

export interface ValidationWarning {
  file: string
  field: string
  message: string
  suggestion: string
  /** Set when the warning is only a framework not imported yet: its mappings are saved until it is. */
  waitingForFramework?: string
}

export interface ValidationError {
  file: string
  line: number | null
  refType: string
  reference: string
  message: string
}

export interface ValidationResult {
  success: boolean
  packSlug: string
  packName: string
  version: string
  errors: ValidationError[]
  warnings: ValidationWarning[]
  errorCount: number
  warningCount: number
  /** From validate: dependencies listed but not imported yet. Import brings them in first. */
  pendingDependencies?: string[]
}

export interface RemovalCheck {
  pack: { id: number; slug: string; name: string; version: string }
  toDelete: PackContentSummary
  /** In the server's words. Empty when the version can be removed. */
  usedBy: string[]
  dryRun: boolean
  deleted?: boolean
  message?: string
}

/** A pack version set on an item, or inherited from one above. */
export interface ItemPack {
  id: number
  portfolioItem: number
  portfolioItemName: string
  libraryPack: number
  slug: string
  name: string
  version: string
  newerVersion: { id: number; version: string } | null
}

/** A framework set on an item, or inherited from one above. */
export interface ItemFramework {
  id: number
  portfolioItem: number
  portfolioItemName: string
  framework: number
  name: string
  version: string
  kind: FrameworkKind
  packVersion: string
  includesAll: boolean
  /** The chosen ones; empty when it includes all. */
  requirements: number[]
  requirementCount: number
  newerVersion: { id: number; version: string; packVersion: string } | null
}

export interface RequirementToDecide {
  sectionCode: string
  inNewVersion: boolean
  /** Control numbers, such as C5. */
  controls: string[]
}

export interface SetFrameworkResponse extends ItemFramework {
  linksAdded: number
  toDecideAgain: RequirementToDecide[]
}

export interface FrameworkSize {
  requirements: number
  items: number
  toMeet: number
}
