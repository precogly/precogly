/** backend/apps/risks/serializers.py */

import i18n from '@/i18n'
import type { Person } from '@/features/organization/types/organization'
import type { Severity } from '@/types/severity'
import type { ControlStatus, ControlSummary, Owned } from '@/types/verification'

export type RiskStatus = 'identified' | 'assessed' | 'treated' | 'monitored' | 'retired'
export type Methodology = 'qualitative-matrix' | 'owasp-risk-rating' | 'manual'
export type ResponseStrategy = 'reduce' | 'accept' | 'share' | 'avoid'
export type ResponseStatus = ControlStatus
export type ResponseCost = 'trivial' | 'low' | 'medium' | 'high' | 'extreme'
export type ResponsePriority = 'none' | 'low' | 'medium' | 'high' | 'critical'
export type ThreatStatus = 'exposed' | 'being-addressed' | 'mitigated'

export interface Rating {
  level: Severity | ''
  /** 1 to 5 for the matrix, 0 to 9 for OWASP, null when rated by hand. */
  likelihood: number | null
  impact: number | null
  likelihoodLevel: string
  impactLevel: string
}

export interface LinkedThreat {
  id: number
  displayNumber: string
  name: string
  severity: Severity | '' | null
  status: ThreatStatus | null
  threatModel: number
  threatModelName: string
}

export interface LinkableThreat extends LinkedThreat {
  likelihood: number | null
  impact: number | null
  itemName: string
}

export interface Linkable {
  threats: LinkableThreat[]
  controls: ControlSummary[]
}

export interface ObjectiveRef {
  id: number
  name: string
  criticality: string
}

export interface RiskResponse extends Owned {
  id: number
  risk: number
  strategy: ResponseStrategy
  description: string
  status: ResponseStatus
  controls: ControlSummary[]
  effectiveness: number | null
  cost: ResponseCost | ''
  priority: ResponsePriority | ''
  targetDate: string | null
}

export interface LastAssessed {
  assessment: number
  approvedAt: string
  nextReview: string | null
  residualLevel: Severity | ''
}

export interface CountedControl extends ControlSummary {
  /** 0 to 1: how far it lowers the likelihood. */
  share: number
}

export interface Risk extends Owned {
  id: number
  refId: string
  portfolioItem: number
  itemName: string
  name: string
  statement: string
  description: string
  domains: string[]
  status: RiskStatus
  methodology: Methodology
  rationale: string
  inherentLikelihood: number | null
  inherentImpact: number | null
  inherentOwaspVector: string
  manualInherentLevel: Severity | ''
  manualResidualLevel: Severity | ''
  targetLevel: Severity | ''
  inherent: Rating
  residual: Rating
  share: number
  aboveTarget: boolean
  threats: LinkedThreat[]
  hiddenThreats: number
  businessObjectives: ObjectiveRef[]
  responses: RiskResponse[]
  lastAssessed: LastAssessed | null
  canEdit: boolean
  createdAt: string
  updatedAt: string
}

export interface RiskDetail extends Risk {
  /** The weakest first. */
  countedControls: CountedControl[]
}

export type RiskInput = Partial<
  Pick<
    Risk,
    | 'portfolioItem'
    | 'name'
    | 'statement'
    | 'description'
    | 'domains'
    | 'status'
    | 'methodology'
    | 'rationale'
    | 'inherentLikelihood'
    | 'inherentImpact'
    | 'inherentOwaspVector'
    | 'manualInherentLevel'
    | 'manualResidualLevel'
    | 'targetLevel'
    | 'owner'
    | 'ownerName'
  >
> & { threatIds?: number[]; businessObjectiveIds?: number[] }

export type ResponseInput = Partial<
  Pick<
    RiskResponse,
    | 'risk'
    | 'strategy'
    | 'description'
    | 'status'
    | 'effectiveness'
    | 'cost'
    | 'priority'
    | 'targetDate'
    | 'owner'
    | 'ownerName'
  >
> & { controlIds?: number[] }

export interface OwaspFactor {
  name: string
  abbreviation: string
  label: string
  options: Array<{ value: number; label: string }>
}

export interface OwaspGroup {
  group: 'threat_agent' | 'vulnerability' | 'technical_impact' | 'business_impact'
  label: string
  factors: OwaspFactor[]
}

export type AssessmentStatus = 'draft' | 'in-progress' | 'completed' | 'approved' | 'superseded'
export type Cadence = 'initial' | 'periodic' | 'continuous' | 'triggered' | 'ad-hoc'
export type Conclusion = 'acceptable' | 'unacceptable' | 'inconclusive'
export type ApprovalMethod = 'second-person' | 'self' | 'admin-override'

export interface Trigger {
  kind: 'control' | 'threat' | 'version' | 'hidden'
  id: number | null
  label: string
}

export interface TriggersInput {
  controls: number[]
  threats: number[]
  versions: number[]
}

export interface Assessment {
  id: number
  refId: string
  portfolioItem: number
  itemName: string
  name: string
  types: string[]
  cadence: Cadence
  status: AssessmentStatus
  performedAt: string
  scope: string
  summary: string
  conclusion: Conclusion | ''
  assumptions: string[]
  recommendations: string[]
  nextReview: string | null
  assessors: Person[]
  triggeredBy: Trigger[]
  overallLevel: Severity | ''
  isFrozen: boolean
  riskCount: number
  submittedBy: Person | null
  submittedAt: string | null
  decidedBy: Person | null
  decidedAt: string | null
  approvalMethod: ApprovalMethod | ''
  overrideReason: string
  decisionComment: string
  canEdit: boolean
  canApprove: boolean
  createdAt: string
  updatedAt: string
}

export type AssessmentInput = Partial<
  Pick<
    Assessment,
    | 'portfolioItem'
    | 'name'
    | 'types'
    | 'cadence'
    | 'performedAt'
    | 'scope'
    | 'summary'
    | 'conclusion'
    | 'assumptions'
    | 'recommendations'
    | 'nextReview'
  >
> & { assessorIds?: number[]; triggers?: TriggersInput }

export interface LeftOut {
  id: number
  name: string
  reason: string
}

/** One risk of a frozen copy, as the CycloneDX document writes it. */
export interface FrozenRisk {
  refId: string
  name: string
  statement: string
  inherentRisk?: { score: { level: Severity } }
  residualRisk?: { score: { level: Severity } }
  targetRisk?: { score: { level: Severity } }
  relatedThreats?: string[]
  owner?: { ref: string }
  responses?: Array<{
    refId: string
    strategy: ResponseStrategy
    status: ResponseStatus
    description?: string
    controls?: string[]
  }>
}

export type AssessmentRisks = {
  leftOut: LeftOut[]
  /** Names of the items no threats could come from. */
  withoutThreatModel: string[]
} & (
  | { frozen: true; risks: FrozenRisk[]; names: Record<string, string> }
  | { frozen: false; overallLevel: Severity | ''; risks: Risk[] }
)

export interface ChangedRisk {
  risk: number
  name: string
  change: 'changed' | 'retired' | 'added'
  residualBefore: Severity | ''
  residualNow: Severity | ''
}

export const RISK_STATUS_LABELS: Record<RiskStatus, string> = {
  get identified() {
    return i18n.t('risks:riskStatusLabels.identified')
  },
  get assessed() {
    return i18n.t('risks:riskStatusLabels.assessed')
  },
  get treated() {
    return i18n.t('risks:riskStatusLabels.treated')
  },
  get monitored() {
    return i18n.t('risks:riskStatusLabels.monitored')
  },
  get retired() {
    return i18n.t('risks:riskStatusLabels.retired')
  },
}

export const METHOD_LABELS: Record<Methodology, string> = {
  get 'qualitative-matrix'() {
    return i18n.t('risks:methodLabels.qualitativeMatrix')
  },
  get 'owasp-risk-rating'() {
    return i18n.t('risks:methodLabels.owaspRiskRating')
  },
  get manual() {
    return i18n.t('risks:methodLabels.manual')
  },
}

export const STRATEGY_LABELS: Record<ResponseStrategy, string> = {
  get reduce() {
    return i18n.t('risks:strategyLabels.reduce')
  },
  get accept() {
    return i18n.t('risks:strategyLabels.accept')
  },
  get share() {
    return i18n.t('risks:strategyLabels.share')
  },
  get avoid() {
    return i18n.t('risks:strategyLabels.avoid')
  },
}

export const COST_LABELS: Record<ResponseCost, string> = {
  get trivial() {
    return i18n.t('risks:costLabels.trivial')
  },
  get low() {
    return i18n.t('risks:costLabels.low')
  },
  get medium() {
    return i18n.t('risks:costLabels.medium')
  },
  get high() {
    return i18n.t('risks:costLabels.high')
  },
  get extreme() {
    return i18n.t('risks:costLabels.extreme')
  },
}

export const PRIORITY_LABELS: Record<ResponsePriority, string> = {
  get none() {
    return i18n.t('risks:priorityLabels.none')
  },
  get low() {
    return i18n.t('risks:priorityLabels.low')
  },
  get medium() {
    return i18n.t('risks:priorityLabels.medium')
  },
  get high() {
    return i18n.t('risks:priorityLabels.high')
  },
  get critical() {
    return i18n.t('risks:priorityLabels.critical')
  },
}

export const THREAT_STATUS_LABELS: Record<ThreatStatus, string> = {
  get exposed() {
    return i18n.t('risks:threatStatusLabels.exposed')
  },
  get 'being-addressed'() {
    return i18n.t('risks:threatStatusLabels.beingAddressed')
  },
  get mitigated() {
    return i18n.t('risks:threatStatusLabels.mitigated')
  },
}

export const ASSESSMENT_STATUS_LABELS: Record<AssessmentStatus, string> = {
  get draft() {
    return i18n.t('risks:assessmentStatusLabels.draft')
  },
  get 'in-progress'() {
    return i18n.t('risks:assessmentStatusLabels.inProgress')
  },
  get completed() {
    return i18n.t('risks:assessmentStatusLabels.completed')
  },
  get approved() {
    return i18n.t('risks:assessmentStatusLabels.approved')
  },
  get superseded() {
    return i18n.t('risks:assessmentStatusLabels.superseded')
  },
}

export const CADENCE_LABELS: Record<Cadence, string> = {
  get initial() {
    return i18n.t('risks:cadenceLabels.initial')
  },
  get periodic() {
    return i18n.t('risks:cadenceLabels.periodic')
  },
  get continuous() {
    return i18n.t('risks:cadenceLabels.continuous')
  },
  get triggered() {
    return i18n.t('risks:cadenceLabels.triggered')
  },
  get 'ad-hoc'() {
    return i18n.t('risks:cadenceLabels.adHoc')
  },
}

export const CONCLUSION_LABELS: Record<Conclusion, string> = {
  get acceptable() {
    return i18n.t('risks:conclusionLabels.acceptable')
  },
  get unacceptable() {
    return i18n.t('risks:conclusionLabels.unacceptable')
  },
  get inconclusive() {
    return i18n.t('risks:conclusionLabels.inconclusive')
  },
}

export const APPROVAL_METHOD_LABELS: Record<ApprovalMethod, string> = {
  get 'second-person'() {
    return i18n.t('risks:approvalMethodLabels.secondPerson')
  },
  get self() {
    return i18n.t('risks:approvalMethodLabels.self')
  },
  get 'admin-override'() {
    return i18n.t('risks:approvalMethodLabels.adminOverride')
  },
}

/** CycloneDX values, as backend/apps/threat_models/tmbom/spec_values.py lists them. */
export const RISK_DOMAINS = [
  'security', 'privacy', 'operational', 'financial', 'regulatory', 'strategic', 'reputation',
  'safety', 'environmental', 'supply-chain', 'technical', 'project', 'ethical', 'societal',
  'human-rights', 'fairness', 'health', 'legal',
]

export const ASSESSMENT_TYPES = [
  'security', 'privacy', 'operational', 'safety', 'financial', 'environmental', 'supply-chain',
  'compliance', 'data-protection-impact', 'fundamental-rights-impact', 'ai-impact',
  'business-impact', 'third-party', 'threat', 'vulnerability', 'model-risk', 'fraud',
]
