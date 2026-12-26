/** backend/apps/controls/serializers.py RequirementSerializer and views.py requirement_rows */

import type { Person } from '@/features/organization/types/organization'
import type { Owned, Verification } from '@/types/verification'
import type { OptOut } from './control'

export type RequirementSource = 'framework' | 'written' | 'threat' | 'test'
export type RequirementPriority = 'critical' | 'high' | 'medium' | 'low'
export type RequirementStatus = 'met' | 'failing' | 'not-checked' | 'no-control' | 'not-applicable'

export interface RequirementThreat {
  id: number
  /** T7 */
  displayNumber: string
  name: string
  threatModel: number
  threatModelName: string
}

export interface RequirementItemStatus {
  portfolioItem: number
  itemName: string
  status: RequirementStatus
  optedOut: boolean
}

export interface RequirementControl {
  link: number
  /** The item this row is about. */
  portfolioItem: number
  id: number
  displayNumber: string
  name: string
  verification: Verification
  ownedByItem: number
  linkedOnItem: number
  fromThreat: boolean
  /** False when opted out of, no longer inherited, recommended, rejected or decommissioned. */
  counts: boolean
}

export interface Requirement extends Owned {
  id: number
  refId: string
  /** R4, or the framework's section code. */
  code: string
  source: RequirementSource
  framework: number | null
  frameworkName: string
  sectionCode: string
  /** Null for a framework's requirement. */
  portfolioItem: number | null
  number: number | null
  name: string
  description: string
  rationale: string
  acceptanceCriteria: Array<{ description: string }>
  priority: RequirementPriority | ''
  sourceLabel: string
  sourceTestId: number | null
  sourceDeletedAt: string | null
  threats: RequirementThreat[]
  closedAt: string | null
  closedReason: string
  createdAt: string
  updatedAt: string
  statuses: RequirementItemStatus[]
  /** On the item asked about. Null on a parent that only groups others. */
  status: RequirementStatus | null
  controls: RequirementControl[]
  /** The nearest item its framework is set on. */
  frameworkFromItem: { id: number; name: string } | null
  /** The threat still has these, but a person took them off here. */
  removedControls: Array<{
    id: number
    displayNumber: string
    name: string
    removedBy: Person | null
  }>
  /** In effect or waiting, on the items shown or above them. */
  optOuts: OptOut[]
}

export interface RequirementInput {
  name?: string
  rationale?: string
  acceptanceCriteria?: Array<{ description: string }>
  priority?: RequirementPriority | ''
  threatIds?: number[]
  owner?: number | null
  ownerName?: string
}

export interface CreateRequirementInput extends RequirementInput {
  name: string
  portfolioItem?: number
  fromTest?: number
}

export interface ThreatsWithoutRequirement {
  setAside: Array<{
    id: number
    displayNumber: string
    name: string
    triageStatus: 'accept' | 'delegate' | 'eliminate'
    threatModel: number
  }>
  notTriaged: number
}

/** The library says this countermeasure satisfies this requirement. */
export interface CountermeasureMapping {
  id: number
  countermeasureLibrary: number
  countermeasureName: string
  countermeasureKey: string
  requirement: number
}

export const REQUIREMENT_STATUS_LABELS: Record<RequirementStatus, string> = {
  met: 'Met',
  failing: 'Failing',
  'not-checked': 'Not checked',
  'no-control': 'No control',
  'not-applicable': 'Not applicable',
}

export const PRIORITY_LABELS: Record<RequirementPriority, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}
