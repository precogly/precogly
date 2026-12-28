/** GET /portfolio-items/<id>/report/. backend/apps/systems/item_report.py */

import type { Person } from '@/features/organization/types/organization'
import type { Figures, NeedsAttention } from '@/features/portfolio/types/figures'
import type { Certification, PortfolioItem } from '@/features/portfolio/types/portfolio'
import type { SignOff, ThreatModelVersion } from '@/features/portfolio/types/sign-off'
import type { Assessment, Risk } from '@/features/risks/types/risk'
import type { Control } from '@/features/verifications/types/control'
import type { Evidence, Outcome } from '@/features/verifications/types/evidence'
import type { Plan } from '@/features/verifications/types/plan'
import type { Requirement } from '@/features/verifications/types/requirement'

export interface ReviewedProof {
  text: string
  links: Evidence['links']
  outcome: Outcome
  comment: string
  addedAt: string
  addedBy: Person | null
  reviewedAt: string
  reviewer: Person | null
  approvalMethod: string
  overrideReason: string
}

export type ReportedControl = Control & {
  isInherited: boolean
  /** Null when the person can't see the proof of the item that owns it. */
  evidence: ReviewedProof[] | null
}

export type FrameworkKind =
  | 'regulation'
  | 'certification'
  | 'guidance'
  | 'verification'
  | 'awareness'
  | 'unspecified'

export interface ReportedFramework {
  id: number
  name: string
  version: string
  kind: FrameworkKind
  issuer: string
}

export interface FrameworkMapping {
  fromFramework: string
  fromCode: string
  fromName: string
  toFramework: string
  toCode: string
  toName: string
}

export interface ItemReport {
  generatedAt: string
  item: Pick<
    PortfolioItem,
    | 'id'
    | 'name'
    | 'typeName'
    | 'description'
    | 'criticality'
    | 'lifecycleState'
    | 'version'
    | 'placedOnMarketOn'
    | 'supportEndsOn'
    | 'ownerName'
    | 'dataHandled'
    | 'dataClassification'
  > & { owningOrgUnit: string; owner: Person | null; certifications: Certification[] }
  itemsIncluded: Array<{ id: number; name: string }>
  figures: Figures
  needsAttention: NeedsAttention[]
  threatModels: Array<{
    id: number
    name: string
    isMain: boolean
    itemName: string
    signOff: SignOff
    versions: ThreatModelVersion[]
  }>
  /** Null when risk assessments are off or the person can't read them. */
  risks: Risk[] | null
  riskAssessments: Assessment[] | null
  controls: ReportedControl[] | null
  plans: Array<Plan & { tests: Evidence[] }> | null
  compliance: {
    frameworks: ReportedFramework[]
    requirements: Requirement[]
    mappings: FrameworkMapping[]
  } | null
}
