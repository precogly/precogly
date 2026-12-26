/** backend/apps/controls/serializers.py PlanSerializer and PlanTestSerializer */

import type { Person } from '@/features/organization/types/organization'

export type PlanType =
  | 'pentest'
  | 'security-assessment'
  | 'control-check'
  | 'compliance-assessment'
  | 'threat-model-driven'
  | 'other'

export interface PlanCounts {
  tests: number
  reviewed: number
  awaitingReview: number
  passed: number
  failed: number
  exploratory: number
}

export interface Plan {
  id: number
  portfolioItem: number
  itemName: string
  name: string
  type: PlanType
  description: string
  startDate: string | null
  dueDate: string | null
  owner: number | null
  ownerPerson: Person | null
  closedAt: string | null
  counts: PlanCounts
  canManage: boolean
  createdAt: string
  updatedAt: string
}

export interface PlanTestInput {
  portfolioItem: number
  name?: string
  controls?: number[]
  requirements?: number[]
}

export interface PlanInput {
  portfolioItem?: number
  name?: string
  type?: PlanType
  description?: string
  dueDate?: string | null
  owner?: number
  newTests?: PlanTestInput[]
}

export const PLAN_TYPE_LABELS: Record<PlanType, string> = {
  pentest: 'Pentest',
  'security-assessment': 'Security assessment',
  'control-check': 'Control check',
  'compliance-assessment': 'Compliance assessment',
  'threat-model-driven': 'Threat model driven',
  other: 'Other',
}
