import type {
  AssumptionTopic,
  AssumptionValidity,
  BusinessObjectiveCriticality,
  LifecyclePhase,
  ModelType,
} from '@/types/domain'
import type { Person } from '@/features/organization/types/organization'
import type { CompletionStatus } from './completion'
import type { Severity } from '@/types/severity'
import type { TriageStatus } from '@/types/triage'
import type { Owned } from '@/types/verification'

export interface ReferenceImage {
  id: number
  threatModel: number
  /** Needs the same sign-in as every other call, so it is fetched, never linked. */
  imageUrl: string
  filename: string
  description: string
  displayOrder: number
  uploadedBy: number | null
  uploadedByEmail: string | null
  createdAt: string
}

/** backend/apps/threat_models/serializers.py BlueprintSerializer */
export interface Blueprint {
  id: number
  threatModel: number
  name: string
  description: string
  modelTypes: ModelType[]
  scopeDescription: string
  displayOrder: number
  formatMetadata: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface CreateBlueprintInput {
  name: string
  description?: string
  modelTypes?: ModelType[]
  scopeDescription?: string
  displayOrder?: number
}

export type UpdateBlueprintInput = Partial<CreateBlueprintInput>

/** GET /threat-models/{id}/blueprints/{blueprintId}/delete_preview/ */
export interface BlueprintDeletePreview {
  blueprint: { id: number; name: string }
  isLast: boolean
  components: number
  flows: number
  zones: number
  boundaries: number
  diagrams: number
  dataAssets: number
  outOfScopeItems: number
  assumptions: number
  /** Scenarios whose only targets sit in this blueprint. */
  threatsDeleted: number
  /** Scenarios that also target rows elsewhere: they stay and lose these targets. */
  threatsLosingTargets: number
}

/** backend/apps/threat_models/serializers.py AssumptionSerializer (rows on a blueprint, plan 4.8) */
export interface Assumption {
  id: number
  blueprint: number
  description: string
  topic: AssumptionTopic | ''
  validity: AssumptionValidity
  impact: string
  owner: number | null
  ownerEmail: string | null
  ownerName: string
  validationMethod: string
  validationDate: string | null
  componentIds: number[]
  components: Array<{ id: number; name: string }>
  displayOrder: number
  formatMetadata: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

export interface CreateAssumptionInput {
  /** Defaults to the model's first blueprint. */
  blueprint?: number
  description: string
  topic?: AssumptionTopic | ''
  validity?: AssumptionValidity
  impact?: string
  owner?: number | null
  ownerName?: string
  validationMethod?: string
  validationDate?: string | null
  /** Components of the same blueprint. */
  componentIds?: number[]
  displayOrder?: number
}

export type UpdateAssumptionInput = Partial<CreateAssumptionInput>

/** backend/apps/systems/objectives.py BusinessObjectiveSerializer */
export interface BusinessObjective extends Owned {
  id: number
  refId: string
  portfolioItem: number
  itemName: string
  name: string
  description: string
  criticality: BusinessObjectiveCriticality | ''
  displayOrder: number
  canEdit: boolean
}

/**
 * A step of a main flow or an alternative flow (backend/apps/threat_models/flow_data.py).
 * The backend renumbers steps 1..n on save; `actor` is an imported ref, shown
 * read-only and kept.
 */
export interface FlowStep {
  number?: number
  description: string
  actor?: string
}

export interface AlternativeFlow {
  name: string
  condition: string
  description?: string
  steps?: FlowStep[]
}

export interface UseCaseException {
  name: string
  condition: string
  description?: string
  /** One string in the spec, not steps. */
  handling?: string
}

/** Use case `flowData`: every list is optional; unknown keys are kept by the backend. */
export interface UseCaseFlowData {
  preconditions?: string[]
  postconditions?: string[]
  successCriteria?: string[]
  notes?: string[]
  mainFlow?: FlowStep[]
  alternativeFlows?: AlternativeFlow[]
  exceptions?: UseCaseException[]
  [key: string]: unknown
}

/** Abuse case `flowData`. */
export interface AbuseCaseFlowData {
  preconditions?: string[]
  mainFlow?: FlowStep[]
  detectionOpportunities?: string[]
  [key: string]: unknown
}

/** A component a use case or abuse case links to. */
export interface LinkedComponent {
  id: number
  name: string
  blueprintId: number
}

/** A flow a use case or abuse case links to; shown as "Source to Destination (name)". */
export interface LinkedFlow {
  id: number
  name: string
  sourceName: string
  destinationName: string
  blueprintId: number
}

/** backend/apps/threat_models/serializers.py UseCaseSerializer */
export interface UseCase {
  id: number
  name: string
  description: string
  flowData: UseCaseFlowData | null
  displayOrder: number
  components: LinkedComponent[]
  flows: LinkedFlow[]
  businessObjectives: { id: number; name: string }[]
  abuseCaseCount: number
  createdAt: string
  updatedAt: string
}

/** Link fields replace what they name; `[]` clears; an omitted field keeps the links. */
export interface UseCaseInput {
  name?: string
  description?: string
  flowData?: UseCaseFlowData
  displayOrder?: number
  componentIds?: number[]
  flowIds?: number[]
  businessObjectiveIds?: number[]
}

/** backend/apps/threat_models/serializers.py AbuseCaseSerializer */
export interface AbuseCase {
  id: number
  name: string
  description: string
  flowData: AbuseCaseFlowData | null
  displayOrder: number
  abuser: { id: number; name: string } | null
  useCases: { id: number; name: string }[]
  components: LinkedComponent[]
  flows: LinkedFlow[]
  threats: { id: number; number: number; displayNumber: string; name: string }[]
  /** Controls an imported abuse case names; read-only. */
  mitigations: { id: number; displayNumber: string; name: string }[]
  createdAt: string
  updatedAt: string
}

export interface AbuseCaseInput {
  name?: string
  description?: string
  flowData?: AbuseCaseFlowData
  displayOrder?: number
  abuserId?: number | null
  useCaseIds?: number[]
  componentIds?: number[]
  flowIds?: number[]
  threatIds?: number[]
}

export type ModelRelationType = 'depends-on' | 'related-to' | 'superseded-by'

/** One relationship as the model sees it (threat_models/relationships.py relationship_payload). */
export interface RelatedModel {
  id: number
  sourceModelId: number
  targetModelId: number
  relationType: ModelRelationType
  /** `outgoing` when this model is the source, `incoming` when it is the target. */
  direction: 'outgoing' | 'incoming'
  /** The other end. */
  model: { id: number; name: string }
}

export interface ThreatModelFrameworkRef {
  id: number
  name: string
  version?: string
}

/** A pack the model's portfolio item uses. */
export interface LibraryPackRef {
  id: number
  name: string
  slug: string
  version: string
  packType: string
}

/** The caller's level on Threat Models at the model's portfolio item. */
export type ThreatModelLevel = 'read' | 'write' | 'approve'

export type VersionState = 'attested' | 'in-review' | 'approved' | 'changes-requested' | 'replaced'
export type SignMethod = 'attested' | 'second-person' | 'self' | 'admin-override'
export type ReviewKind = 'no-concerns' | 'changes-suggested' | 'changes-requested' | 'comment'

/** versions.py _version_line: names, not people. */
export interface VersionLine {
  id: number
  number: number | null
  state: VersionState
  signedAt: string | null
  signedBy: string | null
  submittedAt: string | null
  submittedBy: string | null
}

/** versions.py sign_off_summaries */
export interface SignOff {
  state: 'draft' | VersionState
  changedSince: boolean
  changesSince: number
  lastVersion: VersionLine | null
  waitingVersion: VersionLine | null
  lastReview: { kind: ReviewKind; reviewer: string | null; reviewedAt: string } | null
}

export interface VersionReview {
  id: number
  kind: ReviewKind
  comment: string
  reviewer: Person | null
  createdAt: string
}

/** ThreatModelVersionSerializer */
export interface ThreatModelVersion {
  id: number
  threatModel: number
  number: number | null
  state: VersionState
  note: string
  submittedBy: Person | null
  submittedAt: string | null
  signedBy: Person | null
  signedAt: string | null
  signMethod: SignMethod | ''
  overrideReason: string
  lastChange: number | null
  reviews: VersionReview[]
  createdAt: string
}

export interface ComparedObject {
  refId: string
  kind: string
  name: string
  fields?: Array<{ field: string; before: unknown; after: unknown }>
}

/** compare.py compare_documents */
export interface ChangeGroup {
  group: string
  added: ComparedObject[]
  removed: ComparedObject[]
  changed: ComparedObject[]
}

export interface NamedRow {
  id: number
  displayNumber: string
  name: string
}

/** overview.py checks */
export interface ModelCheck {
  kind: string
  effect: 'blocks' | 'listed' | 'info'
  count: number
  message: string
  threats: NamedRow[]
  controls: NamedRow[]
}

export interface SetAsideThreat {
  id: number
  displayNumber: string
  name: string
  severity: Severity | '' | null
  decision: TriageStatus
  reason: string
}

export interface BeforeSigning {
  nextNumber: number
  needsApproval: boolean
  lastVersion: VersionLine | null
  changes: ChangeGroup[]
  checks: ModelCheck[]
  setAside: SetAsideThreat[]
}

export interface ThreatCounts {
  total: number
  exposed: number
  beingAddressed: number
  mitigated: number
  setAside: number
  setAsideHigh: number
}

export interface ModelOverview {
  threatCounts: ThreatCounts
  completionStatus: CompletionStatus
  needsAttention: ModelCheck[]
}

/** A line of the change log. */
export interface ModelChange {
  id: number
  kind: 'change' | 'note'
  summary: string
  objectType: string
  objectLabel: string
  actor: Person | null
  client: string
  createdAt: string
}

/**
 * backend/apps/threat_models/serializers.py ThreatModelSerializer (detail)
 * and ThreatModelListSerializer. Fields only one of them sends are optional.
 */
export interface ThreatModel {
  id: string
  name: string
  description: string
  portfolioItem: number
  portfolioItemName: string
  /** Portfolio shows the status of the item's main model. */
  isMain: boolean
  signOff?: SignOff
  retiredAt?: string | null
  /** Detail only. */
  retiredByEmail?: string | null
  /** Detail only. */
  myLevel?: ThreatModelLevel
  /** Detail only. */
  frameworks?: ThreatModelFrameworkRef[]
  /** Spec methodology values or custom names; default ["STRIDE"]. */
  methodologies?: string[]
  lifecyclePhase?: LifecyclePhase | ''
  serialNumber?: string
  /** Detail only. */
  blueprints?: Blueprint[]
  /** List only. */
  blueprintCount?: number
  /** Detail only. */
  libraryPacks?: LibraryPackRef[]
  /** Every relationship the model takes part in, with type and direction. Detail only. */
  relatedModels?: RelatedModel[]
  /** Detail only. */
  referenceImages?: ReferenceImage[]
  formatMetadata?: Record<string, unknown>
  createdAt?: string
  updatedAt?: string
  createdBy?: number | null
  createdByEmail?: string | null
  /** Detail only. */
  dfds?: Array<{
    id: string
    name: string
    diagramType?: string
    blueprint?: number
    isPrimary?: boolean
    canvasData?: { nodes?: unknown[]; edges?: unknown[]; notationStyle?: string }
    updatedAt?: string
  }>
}

/** backend/apps/threat_models/serializers.py ThreatModelCreateSerializer */
export interface CreateThreatModelInput {
  name: string
  description?: string
  portfolioItem: number
  referencedModelIds?: number[]
  methodologies?: string[]
}
