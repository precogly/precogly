/** Library packs and what items use. backend/apps/packs/{serializers,views}.py */

import type { FrameworkKind } from '@/features/compliance/types/compliance'

export type PackType = 'components' | 'requirements' | 'taxonomy'

export type PackSource = 'catalog' | 'uploaded' | 'by-hand'

export interface PackContentSummary {
  components: number
  threats: number
  countermeasures: number
  templates: number
  taxonomies: number
  frameworks: number
  requirements: number
  taxonomyEntries: number
}

/** A pack that another one needs or links to. */
export interface PackLink {
  slug: string
  name: string
  /** Empty when no pack with this slug is offered. */
  packType: PackType | ''
  /** Some version of it. */
  isImported: boolean
}

/** A pack that was just imported. Nothing uses it until it is set on an item. */
export interface PackToApply {
  id: number
  slug: string
  name: string
  version: string
  packType: PackType
  frameworks: Array<{
    id: number
    slug: string
    name: string
    version: string
    requirementCount: number
  }>
}

/** A requirement set a pack links to, not imported yet: the links are saved until it is. */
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
  createdAt: string
  waitingFrameworks: WaitingFramework[]
  itemsUsing: number
  isNewest: boolean
  contentSummary: PackContentSummary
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

export interface ValidationWarning {
  file: string
  field: string
  message: string
  suggestion: string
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
  packType: PackType
  name: string
  version: string
  newerVersion: { id: number; version: string } | null
}

/** A requirement set on an item, or inherited from one above. */
export interface ItemFramework {
  id: number
  portfolioItem: number
  portfolioItemName: string
  framework: number
  slug: string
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

/** What taking a pack or requirement set off its item would do. */
export interface ItemRemovalPreview {
  name: string
  itemName: string
  itemsBelow: number
  /** The item above that sets it too, so it keeps applying. Empty when none. */
  stillAppliesFrom: string
  /** How many requirements stop applying. */
  requirements: number
  requirementsWithWork: number
  /** Why this person can't do it. Empty when they can. */
  refusal: string
}

export interface FrameworkSize {
  requirements: number
  items: number
  toMeet: number
}
