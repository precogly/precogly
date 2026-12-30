/** Threats of a threat model. backend/apps/threats/serializers.py */

import i18n from '@/i18n'
import type { TaxonomyEntry, ThreatAccessLevel, ThreatIntent } from '@/types/domain'
import type { Severity } from '@/types/severity'
import type { TriageStatus } from '@/types/triage'
import type { ControlStatus, ControlSummary } from '@/types/verification'
import type { ControlCategory, ControlInput } from '@/features/verifications/types/control'

export type TargetType = 'component' | 'flow' | 'zone' | 'boundary'

export interface TargetRef {
  type: TargetType
  id: number
}

export interface ThreatTarget extends TargetRef {
  name: string | null
  blueprintId: number
  /** Where it is drawn. `analysis-5` stands for a component on no diagram. */
  nodeId?: string | null
  edgeId?: string | null
  dfdId?: string | null
  dfdName?: string | null
}

/** Worked out from the threat's controls. Null when the threat is set aside. */
export type ThreatStatus = 'exposed' | 'being-addressed' | 'mitigated'

export const THREAT_STATUS_LABELS: Record<ThreatStatus, string> = {
  get exposed() {
    return i18n.t('threat-models:threatStatusLabels.exposed')
  },
  get 'being-addressed'() {
    return i18n.t('threat-models:threatStatusLabels.beingAddressed')
  },
  get mitigated() {
    return i18n.t('threat-models:threatStatusLabels.mitigated')
  },
}

/** A control on a threat. No targets: everywhere the threat applies. */
export interface ThreatControlLink {
  id: number
  threat: number
  control: ControlSummary
  targets: ThreatTarget[]
  /** Components, from imported files. Kept for the export and not shown. */
  implementedBy: number[]
  displayOrder: number
}

export interface Vulnerability {
  id?: number
  vulnerabilityId: string
  description: string
  severity: string
  url: string
}

export interface SavedRequirement {
  id: number
  code: string
  isClosed: boolean
}

export interface Threat {
  id: number
  refId: string
  threatModel: number
  number: number
  /** T7 */
  displayNumber: string
  threatLibrary: number | null
  packName: string | null
  name: string
  description: string
  wholeSystem: boolean
  targets: ThreatTarget[]
  triageStatus: TriageStatus
  decisionRationale: string
  status: ThreatStatus | null
  severity: Severity | ''
  likelihood: number | null
  impact: number | null
  /** From likelihood and impact when both are set, else `severity`. */
  shownSeverity: Severity | ''
  taxonomyEntries: TaxonomyEntry[]
  actorPersona: number | null
  actorPersonaName: string | null
  threatActorText: string
  intent: ThreatIntent | ''
  accessLevel: ThreatAccessLevel | ''
  impactDescription: string
  dataAtStake: number[]
  businessObjectiveIds: number[]
  threatSources: { id: number; name: string; slug: string }[]
  abuseCases: { id: number; name: string }[]
  vulnerabilities: Vulnerability[]
  controls: ThreatControlLink[]
  requirement: SavedRequirement | null
  /** Set when a component changed type and the threat needs another look. */
  flaggedAt: string | null
  displayOrder: number
  createdAt: string
  updatedAt: string
}

export interface ThreatInput {
  name?: string
  description?: string
  wholeSystem?: boolean
  targets?: TargetRef[]
  triageStatus?: TriageStatus
  decisionRationale?: string
  severity?: Severity | ''
  likelihood?: number | null
  impact?: number | null
  taxonomyEntryIds?: number[]
  actorPersona?: number | null
  threatActorText?: string
  intent?: ThreatIntent | ''
  accessLevel?: ThreatAccessLevel | ''
  impactDescription?: string
  dataAtStake?: number[]
  businessObjectiveIds?: number[]
  threatSourceIds?: number[]
  abuseCaseIds?: number[]
  vulnerabilities?: Vulnerability[]
}

export interface CreateThreatInput extends ThreatInput {
  threatModel: number
  threatLibrary?: number
}

export interface LibraryPick {
  threatLibrary: number
  targets?: TargetRef[]
  wholeSystem?: boolean
  severity?: Severity | ''
}

/** A requirement that stays as it is although its threat changed. */
export interface LeftRequirement {
  id: number
  code: string
  name: string
  status: string
  /** What a person can close it with. */
  suggestedReason: string
}

export interface TriageOutcome {
  requirementSaved?: { id: number; code: string } | null
  requirementsLeftOpen?: LeftRequirement[]
  requirementsClosed?: LeftRequirement[]
}

export interface LibraryThreat {
  id: number
  /** pack/entry: the same threat in every version of its pack */
  key: string
  name: string
  description: string
  sourcePackName: string
  taxonomyEntries: TaxonomyEntry[]
}

export interface SuggestedThreat {
  severity: Severity | ''
  threat: LibraryThreat
}

export interface Suggestions {
  total: number
  targets: Array<TargetRef & { threats: SuggestedThreat[] }>
}

export interface DismissedSuggestion {
  id: number
  component: number | null
  flow: number | null
  threat: number | null
  packSlug: string
  entrySlug: string
  name: string
}

export interface LibraryCountermeasure {
  id: number
  key: string
  name: string
  description: string
  category: ControlCategory | ''
  sourcePackName: string
  satisfies: { id: number; framework: string; sectionCode: string }[]
}

export interface SuggestedControl {
  countermeasure: LibraryCountermeasure
  /** The control the item already has for it. */
  existingControl: ControlSummary | null
}

export interface LinkControlInput {
  threat: number
  control?: number
  countermeasureLibrary?: number
  /** With a countermeasure: its changed name, description and so on. */
  newControl?: Omit<ControlInput, 'status'>
  status?: ControlStatus
  separate?: boolean
  reopen?: boolean
  targets?: TargetRef[]
}

export interface CanvasPlacement {
  dfdId: string | null
  dfdName: string | null
  isAnalysisOnly?: boolean
}

export interface ThreatAnalysis {
  threatModelId: string
  threats: Threat[]
  totalCount: number
  nodeComponentMap: Record<string, CanvasPlacement & { componentId: number }>
  edgeFlowMap: Record<string, CanvasPlacement & { flowId: number }>
}
