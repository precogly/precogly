/** backend/apps/controls/serializers.py */

import type { Person } from '@/features/organization/types/organization'
import type { WebLink } from '@/features/portfolio/types/portfolio'
import type { ApprovalMethod } from './control'

export type EvidenceState = 'open' | 'awaiting-review' | 'reviewed'
export type Outcome = 'pass' | 'fail'

export interface EvidenceTarget {
  id: number
  control: number | null
  requirement: number | null
  label: string
  name: string
  outcome: Outcome | ''
  comment: string
}

export interface Evidence {
  id: number
  portfolioItem: number
  itemName: string
  plan: number | null
  planName: string | null
  name: string
  text: string
  links: WebLink[]
  state: EvidenceState
  targets: EvidenceTarget[]
  isExploratory: boolean
  createdRequirements: Array<{ id: number; code: string }>
  addedBy: Person | null
  addedAt: string | null
  reviewer: Person | null
  reviewedAt: string | null
  approvalMethod: ApprovalMethod
  overrideReason: string
}

export interface AddEvidenceInput {
  portfolioItem: number
  text: string
  links: WebLink[]
  controls: number[]
  requirements: number[]
}

export interface ReviewResult {
  target: number
  outcome: Outcome
  comment: string
}

export type EvidenceSubject = { control: number } | { requirement: number }
