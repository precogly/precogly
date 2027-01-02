import i18n from '@/i18n'
import type { STRIDECategory, AssumptionValidity } from '@/types/domain'
import { ASSUMPTION_VALIDITY } from '@/types/domain'
import { SEVERITIES, SEVERITY_LABELS, type Severity } from '@/types/severity'
import type { ControlStatus } from '@/types/verification'

/**
 * The guest editor's data model (plan section 11.9).
 *
 * A threat sits on several targets, on a zone or boundary, or on the whole
 * system; a countermeasure is linked to several threats and has its own
 * scope. Both carry numbers that are never reused. Everything the guest
 * editor does not model travels as passthrough and is written back on save.
 */

export type ThreatStatus = 'open' | 'accept' | 'mitigate' | 'delegate' | 'eliminate'

/** The four target kinds, named as the backend names them. */
export type GuestTargetType = 'component' | 'flow' | 'zone' | 'boundary'

export interface GuestTargetRef {
  /** The canvas node id (component, zone) or edge id (flow, boundary). */
  id: string
  type: GuestTargetType
}

/** One severity box. Empty is "Not rated". */
export type GuestRatingLevel = Severity | ''

export const GUEST_RATING_LEVELS: { value: Severity; label: string }[] = SEVERITIES.map((value) => ({
  value,
  get label() {
    return SEVERITY_LABELS[value]
  },
}))

/** Keys and values an opened file carried that the guest editor does not model. */
export type GuestPassthrough = Record<string, unknown>

export interface GuestThreat {
  id: string
  /** T<number>. Allocated from the document counter, never reused (M12). */
  number: number
  name: string
  description: string
  level: GuestRatingLevel
  category?: STRIDECategory
  status: ThreatStatus
  decisionRationale?: string
  /** Targets on this diagram. Empty with `wholeSystem` false only while hidden targets remain. */
  targets: GuestTargetRef[]
  /** A whole-system threat is a flag, never an empty target list (H9). */
  wholeSystem: boolean
  /** Refs the file named that are not on this diagram (another blueprint, a hidden element). */
  hiddenTargetRefs: string[]
  /** How many of the hidden refs point into another blueprint (G8, L10). */
  hiddenBlueprintTargetCount: number
  createdAt: string
  /** The scenario's refId when it came from a file, so it stays stable. */
  refId?: string
  /** The refs of the threats the scenario realizes, in file order. */
  abstractRefs?: string[]
  /** Scenario keys and properties the guest editor does not model. */
  passthrough?: GuestPassthrough
}

export type ControlFunction = 'preventive' | 'detective' | 'corrective' | 'deterrent' | 'recovery' | 'compensating'
export type ControlNature = 'technical' | 'administrative' | 'physical'

export interface GuestCountermeasure {
  id: string
  /** C<number>. Allocated from the document counter, never reused. */
  number: number
  /** Several threats per countermeasure (#529). */
  threatIds: string[]
  name: string
  description: string
  status: ControlStatus
  /** May be empty for a control from a file that names none; the dialog asks for one. */
  controlFunction: ControlFunction[]
  /** Empty for a control from a file that names none. */
  controlNature: ControlNature | ''
  /** What the control applies to. Empty means wherever its threats apply. */
  targets: GuestTargetRef[]
  /** `appliesTo` refs that are not on this diagram. */
  hiddenTargetRefs: string[]
  createdAt: string
  refId?: string
  passthrough?: GuestPassthrough
}

export const GUEST_CONTROL_FUNCTIONS = [
  { value: 'preventive' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.preventive') }, get description() { return i18n.t('guest-editor:guestControlFunctions.preventiveDescription') } },
  { value: 'detective' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.detective') }, get description() { return i18n.t('guest-editor:guestControlFunctions.detectiveDescription') } },
  { value: 'corrective' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.corrective') }, get description() { return i18n.t('guest-editor:guestControlFunctions.correctiveDescription') } },
  { value: 'deterrent' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.deterrent') }, get description() { return i18n.t('guest-editor:guestControlFunctions.deterrentDescription') } },
  { value: 'recovery' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.recovery') }, get description() { return i18n.t('guest-editor:guestControlFunctions.recoveryDescription') } },
  { value: 'compensating' as const, get label() { return i18n.t('guest-editor:guestControlFunctions.compensating') }, get description() { return i18n.t('guest-editor:guestControlFunctions.compensatingDescription') } },
] as const

export const GUEST_CONTROL_NATURES = [
  { value: 'technical' as const, get label() { return i18n.t('guest-editor:guestControlNatures.technical') }, get description() { return i18n.t('guest-editor:guestControlNatures.technicalDescription') } },
  { value: 'administrative' as const, get label() { return i18n.t('guest-editor:guestControlNatures.administrative') }, get description() { return i18n.t('guest-editor:guestControlNatures.administrativeDescription') } },
  { value: 'physical' as const, get label() { return i18n.t('guest-editor:guestControlNatures.physical') }, get description() { return i18n.t('guest-editor:guestControlNatures.physicalDescription') } },
] as const

// --- System Context types ---

export interface GuestSessionMetadata {
  facilitator: string
  participants: string[]
  meetingDate: string // ISO date (YYYY-MM-DD) or empty
}

export interface GuestSystemInfo {
  description: string
  criticality: 'low' | 'medium' | 'high' | 'critical'
}

export interface GuestDataAsset {
  id: string
  name: string
  description: string
  classification: string
  confidentiality: 'low' | 'medium' | 'high'
  integrity: 'low' | 'medium' | 'high'
  availability: 'low' | 'medium' | 'high'
  complianceTags: string[]
  dataSensitivity: string[]
  refId?: string
  passthrough?: GuestPassthrough
}

export interface GuestAssumption {
  id: string
  description: string
  /** The spec's four validity values. */
  validity: AssumptionValidity
  /** One spec topic, or empty. A custom topic object from a file is kept in passthrough. */
  topic: string
  refId?: string
  passthrough?: GuestPassthrough
}

export interface GuestOutOfScopeItem {
  id: string
  name: string
  reason: string
}

export interface GuestSystemContext {
  session: GuestSessionMetadata
  systemInfo: GuestSystemInfo
  dataAssets: GuestDataAsset[]
  assumptions: GuestAssumption[]
  outOfScopeItems: GuestOutOfScopeItem[]
}

/**
 * The document's identity, counters and everything kept for write-back
 * (plan 11.9: serial number, version, the two counters, further blueprints,
 * unknown sections).
 */
export interface GuestDocumentState {
  /** `urn:uuid:...`, created once and kept across saves (I4). */
  serialNumber: string
  /** Raised on save when the content changed. */
  version: number
  /** Digest of the last written or opened content; null for a new document. */
  exportDigest: string | null
  nextThreatNumber: number
  nextCountermeasureNumber: number
  /** Everything the file carried that the guest editor does not model. */
  kept: GuestKeptContent
}

export interface GuestKeptContent {
  /** Top-level sections and keys other than the ones the guest editor writes. */
  document: Record<string, unknown>
  /** `metadata` keys other than timestamp and tools. */
  metadata: Record<string, unknown>
  /** The system's entry in `definitions.components`, as it arrived. */
  itemComponent: Record<string, unknown> | null
  /** Document-level properties, in order, for order-preserving write-back. */
  documentProperties: { name: string; value?: string }[]
  /** The first blueprint's keys the guest editor does not regenerate. */
  blueprint: Record<string, unknown>
  /** The first blueprint's refId, name (when it is not the title) and model types. */
  blueprintRef: string | null
  blueprintName: string | null
  blueprintModelTypes: unknown[] | null
  /** Blueprints after the first, written back unchanged (G8). */
  extraBlueprints: unknown[]
  /** First-blueprint entries that are not on the diagram, by section, written back whole. */
  hiddenEntries: Record<string, Record<string, unknown>[]>
  /** The refIds of each section's entries in file order, so a save keeps the order. */
  entryOrder: Record<string, string[]>
  /** Unknown keys and properties of each diagram element's entry, by refId. */
  entries: Record<string, Record<string, unknown>>
  /** `threats` section keys other than threats, threatScenarios and trustBoundaries. */
  threatsSection: Record<string, unknown>
  /** `threats.threats` entries by refId, as they arrived. */
  abstractThreats: Record<string, Record<string, unknown>>
  abstractThreatOrder: string[]
  /** Those whose name and description are the threat's own, so edits go there. */
  ownedThreats: string[]
  /** Those no scenario realizes: not shown, written back. */
  unrealizedThreats: string[]
  /** Trust boundary entries by boundary ref, as they arrived. */
  trustBoundaries: Record<string, Record<string, unknown>>
  /** The Precogly visualization entry's keys other than the attachment. */
  visualization: Record<string, unknown> | null
  /** Canvas keys other than nodes and edges (snake_case, as stored). */
  canvasExtras: Record<string, unknown>
  /** Scope keys other than the ones regenerated. */
  scope: Record<string, unknown>
  /** Whether the file carried a scope object at all. */
  hadScope: boolean
}

export function emptyKeptContent(): GuestKeptContent {
  return {
    document: {},
    metadata: {},
    itemComponent: null,
    documentProperties: [],
    blueprint: {},
    blueprintRef: null,
    blueprintName: null,
    blueprintModelTypes: null,
    extraBlueprints: [],
    hiddenEntries: {},
    entryOrder: {},
    entries: {},
    threatsSection: {},
    abstractThreats: {},
    abstractThreatOrder: [],
    ownedThreats: [],
    unrealizedThreats: [],
    trustBoundaries: {},
    visualization: null,
    canvasExtras: {},
    scope: {},
    hadScope: false,
  }
}

export const GUEST_CRITICALITY_OPTIONS = [
  { value: 'low', get label() { return i18n.t('guest-editor:guestCriticalityOptions.low') } },
  { value: 'medium', get label() { return i18n.t('guest-editor:guestCriticalityOptions.medium') } },
  { value: 'high', get label() { return i18n.t('guest-editor:guestCriticalityOptions.high') } },
  { value: 'critical', get label() { return i18n.t('guest-editor:guestCriticalityOptions.critical') } },
] as const

export const GUEST_CIA_LEVELS = [
  { value: 'low', get label() { return i18n.t('guest-editor:guestCiaLevels.low') } },
  { value: 'medium', get label() { return i18n.t('guest-editor:guestCiaLevels.medium') } },
  { value: 'high', get label() { return i18n.t('guest-editor:guestCiaLevels.high') } },
] as const

/** The spec's assumption validity vocabulary (plan 11.9). */
export const GUEST_ASSUMPTION_VALIDITY = ASSUMPTION_VALIDITY

export const GUEST_THREAT_STATUS_OPTIONS = [
  { value: 'open', get label() { return i18n.t('guest-editor:guestThreatStatusOptions.open') }, get description() { return i18n.t('guest-editor:guestThreatStatusOptions.openDescription') } },
  { value: 'accept', get label() { return i18n.t('guest-editor:guestThreatStatusOptions.accept') }, get description() { return i18n.t('guest-editor:guestThreatStatusOptions.acceptDescription') } },
  { value: 'mitigate', get label() { return i18n.t('guest-editor:guestThreatStatusOptions.mitigate') }, get description() { return i18n.t('guest-editor:guestThreatStatusOptions.mitigateDescription') } },
  { value: 'delegate', get label() { return i18n.t('guest-editor:guestThreatStatusOptions.delegate') }, get description() { return i18n.t('guest-editor:guestThreatStatusOptions.delegateDescription') } },
  { value: 'eliminate', get label() { return i18n.t('guest-editor:guestThreatStatusOptions.eliminate') }, get description() { return i18n.t('guest-editor:guestThreatStatusOptions.eliminateDescription') } },
] as const

export function threatStatusLabel(status: ThreatStatus): string {
  return GUEST_THREAT_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status
}

export const RATIONALE_REQUIRED_STATUSES: ThreatStatus[] = ['accept', 'delegate', 'eliminate']

export const STATUS_COLORS: Record<ThreatStatus, string> = {
  open: 'bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-300',
  accept: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300',
  mitigate: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  delegate: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
  eliminate: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
}

export function threatDisplayNumber(threat: Pick<GuestThreat, 'number'>): string {
  return `T${threat.number}`
}

export function countermeasureDisplayNumber(countermeasure: Pick<GuestCountermeasure, 'number'>): string {
  return `C${countermeasure.number}`
}

/** Whether a threat names the given canvas element as a target. */
export function threatTargetsElement(threat: GuestThreat, elementId: string): boolean {
  return threat.targets.some((target) => target.id === elementId)
}

export function getThreatWarning(
  threat: GuestThreat,
  countermeasureCount: number
): string | null {
  if (
    RATIONALE_REQUIRED_STATUSES.includes(threat.status) &&
    !threat.decisionRationale?.trim()
  ) {
    return i18n.t('guest-editor:types.decisionRationaleRecommendedFor', { status: threat.status })
  }
  if (threat.status === 'mitigate' && countermeasureCount === 0) {
    return i18n.t('guest-editor:types.statusIsMitigateButNoControls')
  }
  return null
}
