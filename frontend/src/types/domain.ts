/**
 * Shared domain types - single source of truth for enum values and common types.
 * These types match backend TextChoices exactly.
 */

import i18n from '@/i18n'

// STRIDE Categories - kebab-case IDs matching TaxonomyEntry.external_id
export type STRIDECategory =
  | 'spoofing'
  | 'tampering'
  | 'repudiation'
  | 'information-disclosure'
  | 'denial-of-service'
  | 'elevation-of-privilege'

export const STRIDE_CATEGORIES: { value: STRIDECategory; label: string }[] = [
  { value: 'spoofing', get label() { return i18n.t('common:strideCategories.spoofing') } },
  { value: 'tampering', get label() { return i18n.t('common:strideCategories.tampering') } },
  { value: 'repudiation', get label() { return i18n.t('common:strideCategories.repudiation') } },
  { value: 'information-disclosure', get label() { return i18n.t('common:strideCategories.informationDisclosure') } },
  { value: 'denial-of-service', get label() { return i18n.t('common:strideCategories.denialOfService') } },
  { value: 'elevation-of-privilege', get label() { return i18n.t('common:strideCategories.elevationOfPrivilege') } },
]

// STRIDE display configuration with colors
export const STRIDE_CONFIG: Record<
  STRIDECategory,
  { label: string; shortLabel: string; description: string; color: string }
> = {
  spoofing: {
    get label() {
      return i18n.t('common:strideConfig.spoofing')
    },
    shortLabel: 'S',
    get description() {
      return i18n.t('common:strideConfig.spoofingDescription')
    },
    color: '#ef4444', // red
  },
  tampering: {
    get label() {
      return i18n.t('common:strideConfig.tampering')
    },
    shortLabel: 'T',
    get description() {
      return i18n.t('common:strideConfig.tamperingDescription')
    },
    color: '#f97316', // orange
  },
  repudiation: {
    get label() {
      return i18n.t('common:strideConfig.repudiation')
    },
    shortLabel: 'R',
    get description() {
      return i18n.t('common:strideConfig.repudiationDescription')
    },
    color: '#eab308', // yellow
  },
  'information-disclosure': {
    get label() {
      return i18n.t('common:strideConfig.informationDisclosure')
    },
    shortLabel: 'I',
    get description() {
      return i18n.t('common:strideConfig.informationDisclosureDescription')
    },
    color: '#22c55e', // green
  },
  'denial-of-service': {
    get label() {
      return i18n.t('common:strideConfig.denialOfService')
    },
    shortLabel: 'D',
    get description() {
      return i18n.t('common:strideConfig.denialOfServiceDescription')
    },
    color: '#3b82f6', // blue
  },
  'elevation-of-privilege': {
    get label() {
      return i18n.t('common:strideConfig.elevationOfPrivilege')
    },
    shortLabel: 'E',
    get description() {
      return i18n.t('common:strideConfig.elevationOfPrivilegeDescription')
    },
    color: '#8b5cf6', // purple
  },
}

// Taxonomy entry from the unified taxonomy system
// id and taxonomyName are optional to support snapshot entries (after pack unimport)
export interface TaxonomyEntry {
  id?: number
  taxonomySlug: string
  taxonomyName?: string
  externalId: string
  title: string
  referenceUrl?: string
  source?: 'library' | 'instance' | 'snapshot'
}

// Lightweight subset used by TaxonomyBadges and helper functions (e.g. pack previews)
export type TaxonomyBadgeEntry = Pick<TaxonomyEntry, 'taxonomySlug' | 'externalId' | 'title'> & {
  referenceUrl?: string
}

// Taxonomy-agnostic color configuration per taxonomy slug
export const TAXONOMY_COLOR_CONFIG: Record<string, { bg: string; text: string; border: string }> = {
  capec: { bg: 'bg-cyan-50 dark:bg-cyan-950', text: 'text-cyan-700 dark:text-cyan-300', border: 'border-cyan-200 dark:border-cyan-800' },
  cwe: { bg: 'bg-amber-50 dark:bg-amber-950', text: 'text-amber-700 dark:text-amber-300', border: 'border-amber-200 dark:border-amber-800' },
  'mitre-attack': { bg: 'bg-indigo-50 dark:bg-indigo-950', text: 'text-indigo-700 dark:text-indigo-300', border: 'border-indigo-200 dark:border-indigo-800' },
  'mitre-attack-ics': { bg: 'bg-rose-50 dark:bg-rose-950', text: 'text-rose-700 dark:text-rose-300', border: 'border-rose-200 dark:border-rose-800' },
}

const TAXONOMY_COLOR_FALLBACK = { bg: 'bg-slate-50 dark:bg-slate-950', text: 'text-slate-600 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-800' }

/**
 * Returns a human-readable display label for a taxonomy entry.
 * - STRIDE → human-readable label (e.g., "Tampering")
 * - CAPEC → externalId as-is (e.g., "CAPEC-88"); a bare "88" from older data gets the prefix
 * - CWE → externalId as-is (e.g., "CWE-78")
 * - ATT&CK → externalId as-is (e.g., "T1190")
 * - Unknown → externalId or title
 */
export function formatTaxonomyEntryLabel(entry: TaxonomyBadgeEntry): string {
  if (entry.taxonomySlug === 'stride') {
    const strideConfig = STRIDE_CONFIG[entry.externalId as STRIDECategory]
    return strideConfig?.label ?? entry.externalId
  }
  if (entry.taxonomySlug === 'capec') {
    return entry.externalId.startsWith('CAPEC-') ? entry.externalId : `CAPEC-${entry.externalId}`
  }
  // CWE and ATT&CK externalIds already include their prefix
  if (entry.taxonomySlug === 'cwe' || entry.taxonomySlug === 'mitre-attack') {
    return entry.externalId
  }
  return entry.externalId || entry.title
}

/**
 * Returns the hex color string for a STRIDE entry, used as an inline style.
 * Other taxonomies are coloured by getTaxonomyEntryBgClass; for them this
 * returns a neutral gray fallback.
 */
export function getTaxonomyEntryColor(entry: TaxonomyBadgeEntry): string {
  if (entry.taxonomySlug === 'stride') {
    const strideConfig = STRIDE_CONFIG[entry.externalId as STRIDECategory]
    return strideConfig?.color ?? '#64748b'
  }
  return '#64748b'
}

/**
 * Returns the Tailwind background class string for a taxonomy entry.
 * Returns null for STRIDE (uses inline style instead).
 */
export function getTaxonomyEntryBgClass(entry: TaxonomyBadgeEntry): string | null {
  if (entry.taxonomySlug === 'stride') {
    return null
  }
  const config = TAXONOMY_COLOR_CONFIG[entry.taxonomySlug] ?? TAXONOMY_COLOR_FALLBACK
  return `${config.bg} ${config.text} ${config.border}`
}

// Installation Status - matches backend OrganizationPackInstallation.Status
export type InstallationStatus = 'installed' | 'pendingUpdate' | 'failed'

// Criticality levels
export type Criticality = 'low' | 'medium' | 'high' | 'critical'

// Zone color options for the color picker
export const ZONE_COLOR_OPTIONS = [
  { get label() { return i18n.t('common:zoneColorOptions.red') }, borderColor: '#ef4444', color: 'rgba(239, 68, 68, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.orange') }, borderColor: '#f97316', color: 'rgba(249, 115, 22, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.amber') }, borderColor: '#f59e0b', color: 'rgba(245, 158, 11, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.green') }, borderColor: '#22c55e', color: 'rgba(34, 197, 94, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.teal') }, borderColor: '#14b8a6', color: 'rgba(20, 184, 166, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.blue') }, borderColor: '#3b82f6', color: 'rgba(59, 130, 246, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.purple') }, borderColor: '#8b5cf6', color: 'rgba(139, 92, 246, 0.1)' },
  { get label() { return i18n.t('common:zoneColorOptions.pink') }, borderColor: '#ec4899', color: 'rgba(236, 72, 153, 0.1)' },
] as const

/**
 * Get the background + border color config for a zone, given its stored borderColor.
 * Falls back to green when unset, matching the picker's default.
 */
export function getZoneColorConfig(zoneColor?: string): { color: string; borderColor: string } {
  if (zoneColor) {
    const option = ZONE_COLOR_OPTIONS.find(o => o.borderColor === zoneColor)
    if (option) return { color: option.color, borderColor: option.borderColor }
  }
  return { color: 'rgba(34, 197, 94, 0.1)', borderColor: '#22c55e' }
}

// Trust Zone Preset Names - Conceptual zone names for the Name dropdown
export type TrustZonePresetName = 'internal' | 'external' | 'dmz' | 'partner'

export const TRUST_ZONE_PRESET_NAMES: { value: TrustZonePresetName; label: string; description: string }[] = [
  { value: 'internal', get label() { return i18n.t('common:trustZonePresetNames.internal') }, get description() { return i18n.t('common:trustZonePresetNames.internalDescription') } },
  { value: 'external', get label() { return i18n.t('common:trustZonePresetNames.external') }, get description() { return i18n.t('common:trustZonePresetNames.externalDescription') } },
  { value: 'dmz', label: 'DMZ', get description() { return i18n.t('common:trustZonePresetNames.dmzDescription') } },
  { value: 'partner', get label() { return i18n.t('common:trustZonePresetNames.partner') }, get description() { return i18n.t('common:trustZonePresetNames.partnerDescription') } },
]

// ---------------------------------------------------------------------------
// CycloneDX TM-BOM value lists, mirrored from the backend (issues #583/#584).
// Each list names the backend file it copies. The backend is the source of
// truth; change it there first.
// ---------------------------------------------------------------------------

export interface LabeledValue<T extends string> {
  value: T
  label: string
}

// backend/apps/systems/crossing.py ZONE_TYPES
export type ZoneType =
  | 'availability'
  | 'compliance'
  | 'data'
  | 'deployment'
  | 'functional'
  | 'geographic'
  | 'logical'
  | 'network'
  | 'organizational'
  | 'physical'
  | 'process'
  | 'tenant'
  | 'trust'

export const ZONE_TYPES: LabeledValue<ZoneType>[] = [
  { value: 'trust', get label() { return i18n.t('common:zoneTypes.trust') } },
  { value: 'network', get label() { return i18n.t('common:zoneTypes.network') } },
  { value: 'availability', get label() { return i18n.t('common:zoneTypes.availability') } },
  { value: 'compliance', get label() { return i18n.t('common:zoneTypes.compliance') } },
  { value: 'data', get label() { return i18n.t('common:zoneTypes.data') } },
  { value: 'deployment', get label() { return i18n.t('common:zoneTypes.deployment') } },
  { value: 'functional', get label() { return i18n.t('common:zoneTypes.functional') } },
  { value: 'geographic', get label() { return i18n.t('common:zoneTypes.geographic') } },
  { value: 'logical', get label() { return i18n.t('common:zoneTypes.logical') } },
  { value: 'organizational', get label() { return i18n.t('common:zoneTypes.organizational') } },
  { value: 'physical', get label() { return i18n.t('common:zoneTypes.physical') } },
  { value: 'process', get label() { return i18n.t('common:zoneTypes.process') } },
  { value: 'tenant', get label() { return i18n.t('common:zoneTypes.tenant') } },
]
export const DEFAULT_ZONE_TYPE: ZoneType = 'trust'
/** Zone types that carry a trust level (plan 11.11: trust and network zones). */
export const ZONE_TYPES_WITH_TRUST_LEVEL: ZoneType[] = ['trust', 'network']

// backend/apps/systems/crossing.py BOUNDARY_TYPES
export type BoundaryType =
  | 'data'
  | 'functional'
  | 'network'
  | 'organizational'
  | 'physical'
  | 'process'
  | 'trust'

export const BOUNDARY_TYPES: LabeledValue<BoundaryType>[] = [
  { value: 'trust', get label() { return i18n.t('common:boundaryTypes.trust') } },
  { value: 'network', get label() { return i18n.t('common:boundaryTypes.network') } },
  { value: 'data', get label() { return i18n.t('common:boundaryTypes.data') } },
  { value: 'functional', get label() { return i18n.t('common:boundaryTypes.functional') } },
  { value: 'organizational', get label() { return i18n.t('common:boundaryTypes.organizational') } },
  { value: 'physical', get label() { return i18n.t('common:boundaryTypes.physical') } },
  { value: 'process', get label() { return i18n.t('common:boundaryTypes.process') } },
]
export const DEFAULT_BOUNDARY_TYPE: BoundaryType = 'trust'

// backend/apps/systems/crossing.py FLOW_TYPES and DATA_LIKE_FLOW_TYPES
export type FlowType =
  | 'control'
  | 'data'
  | 'energy'
  | 'event'
  | 'financial'
  | 'message'
  | 'physical'
  | 'process'
  | 'signal'

export const FLOW_TYPES: LabeledValue<FlowType>[] = [
  { value: 'data', get label() { return i18n.t('common:flowTypes.data') } },
  { value: 'message', get label() { return i18n.t('common:flowTypes.message') } },
  { value: 'event', get label() { return i18n.t('common:flowTypes.event') } },
  { value: 'control', get label() { return i18n.t('common:flowTypes.control') } },
  { value: 'process', get label() { return i18n.t('common:flowTypes.process') } },
  { value: 'signal', get label() { return i18n.t('common:flowTypes.signal') } },
  { value: 'financial', get label() { return i18n.t('common:flowTypes.financial') } },
  { value: 'energy', get label() { return i18n.t('common:flowTypes.energy') } },
  { value: 'physical', get label() { return i18n.t('common:flowTypes.physical') } },
]
export const DEFAULT_FLOW_TYPE: FlowType = 'data'
/** Flow types that carry protocol, port and encryption (plan 11.11). */
export const DATA_LIKE_FLOW_TYPES: FlowType[] = ['data', 'message', 'event']

export function isDataLikeFlowType(flowType: FlowType): boolean {
  return DATA_LIKE_FLOW_TYPES.includes(flowType)
}

// backend/apps/systems/crossing.py ASSET_TYPES (the spec asset types; a
// component's "kind"). CATEGORY_TO_KIND gives the default per DFD category.
export type ComponentKind =
  | 'actor'
  | 'agent'
  | 'api'
  | 'broker'
  | 'cache'
  | 'component'
  | 'container'
  | 'data'
  | 'data-store'
  | 'device'
  | 'endpoint'
  | 'function'
  | 'gateway'
  | 'infrastructure'
  | 'interface'
  | 'model'
  | 'module'
  | 'network'
  | 'process'
  | 'queue'
  | 'resource'
  | 'service'
  | 'stream'
  | 'subsystem'
  | 'system'
  | 'tool'

export const COMPONENT_KINDS: LabeledValue<ComponentKind>[] = [
  { value: 'actor', get label() { return i18n.t('common:componentKinds.actor') } },
  { value: 'agent', get label() { return i18n.t('common:componentKinds.agent') } },
  { value: 'api', label: 'API' },
  { value: 'broker', get label() { return i18n.t('common:componentKinds.broker') } },
  { value: 'cache', get label() { return i18n.t('common:componentKinds.cache') } },
  { value: 'component', get label() { return i18n.t('common:componentKinds.component') } },
  { value: 'container', get label() { return i18n.t('common:componentKinds.container') } },
  { value: 'data', get label() { return i18n.t('common:componentKinds.data') } },
  { value: 'data-store', get label() { return i18n.t('common:componentKinds.dataStore') } },
  { value: 'device', get label() { return i18n.t('common:componentKinds.device') } },
  { value: 'endpoint', get label() { return i18n.t('common:componentKinds.endpoint') } },
  { value: 'function', get label() { return i18n.t('common:componentKinds.function') } },
  { value: 'gateway', get label() { return i18n.t('common:componentKinds.gateway') } },
  { value: 'infrastructure', get label() { return i18n.t('common:componentKinds.infrastructure') } },
  { value: 'interface', get label() { return i18n.t('common:componentKinds.interface') } },
  { value: 'model', get label() { return i18n.t('common:componentKinds.model') } },
  { value: 'module', get label() { return i18n.t('common:componentKinds.module') } },
  { value: 'network', get label() { return i18n.t('common:componentKinds.network') } },
  { value: 'process', get label() { return i18n.t('common:componentKinds.process') } },
  { value: 'queue', get label() { return i18n.t('common:componentKinds.queue') } },
  { value: 'resource', get label() { return i18n.t('common:componentKinds.resource') } },
  { value: 'service', get label() { return i18n.t('common:componentKinds.service') } },
  { value: 'stream', get label() { return i18n.t('common:componentKinds.stream') } },
  { value: 'subsystem', get label() { return i18n.t('common:componentKinds.subsystem') } },
  { value: 'system', get label() { return i18n.t('common:componentKinds.system') } },
  { value: 'tool', get label() { return i18n.t('common:componentKinds.tool') } },
]
export const DEFAULT_COMPONENT_KIND: ComponentKind = 'component'

/** backend/apps/systems/crossing.py CATEGORY_TO_KIND, by backend category. */
export const CATEGORY_TO_KIND: Record<string, ComponentKind> = {
  process: 'process',
  datastore: 'data-store',
  external_human_actor: 'actor',
  external_system_actor: 'actor',
}

// backend/apps/systems/crossing.py AUTHENTICATION_TYPES plus UNSPECIFIED (our
// own placeholder: authenticated, method not recorded, I9).
export type AuthenticationType =
  | 'api-key'
  | 'basic'
  | 'bearer'
  | 'biometric'
  | 'certificate'
  | 'digest'
  | 'eap'
  | 'fido2'
  | 'form'
  | 'hmac'
  | 'jwt'
  | 'kerberos'
  | 'ldap'
  | 'magic-link'
  | 'mtls'
  | 'none'
  | 'ntlm'
  | 'oauth1'
  | 'oauth2'
  | 'oidc'
  | 'pin'
  | 'psk'
  | 'push'
  | 'radius'
  | 'saml'
  | 'scram'
  | 'session-cookie'
  | 'ssh'
  | 'totp'
  | 'unspecified'

export const UNSPECIFIED_AUTHENTICATION: AuthenticationType = 'unspecified'
export const NO_AUTHENTICATION: AuthenticationType = 'none'

/** The spec list with the common methods first, as the pickers show it. */
export const AUTHENTICATION_TYPES: LabeledValue<AuthenticationType>[] = [
  { value: 'none', get label() { return i18n.t('common:authenticationTypes.none') } },
  { value: 'unspecified', get label() { return i18n.t('common:authenticationTypes.unspecified') } },
  { value: 'oauth2', label: 'OAuth 2.0' },
  { value: 'oidc', get label() { return i18n.t('common:authenticationTypes.oidc') } },
  { value: 'saml', label: 'SAML' },
  { value: 'jwt', label: 'JWT' },
  { value: 'bearer', label: 'Bearer token' },
  { value: 'api-key', get label() { return i18n.t('common:authenticationTypes.apiKey') } },
  { value: 'session-cookie', get label() { return i18n.t('common:authenticationTypes.sessionCookie') } },
  { value: 'form', get label() { return i18n.t('common:authenticationTypes.form') } },
  { value: 'basic', get label() { return i18n.t('common:authenticationTypes.basic') } },
  { value: 'mtls', get label() { return i18n.t('common:authenticationTypes.mtls') } },
  { value: 'certificate', get label() { return i18n.t('common:authenticationTypes.certificate') } },
  { value: 'totp', label: 'TOTP' },
  { value: 'fido2', label: 'FIDO2' },
  { value: 'biometric', get label() { return i18n.t('common:authenticationTypes.biometric') } },
  { value: 'push', get label() { return i18n.t('common:authenticationTypes.push') } },
  { value: 'pin', label: 'PIN' },
  { value: 'magic-link', get label() { return i18n.t('common:authenticationTypes.magicLink') } },
  { value: 'kerberos', get label() { return i18n.t('common:authenticationTypes.kerberos') } },
  { value: 'ldap', label: 'LDAP' },
  { value: 'ntlm', label: 'NTLM' },
  { value: 'radius', label: 'RADIUS' },
  { value: 'eap', label: 'EAP' },
  { value: 'digest', get label() { return i18n.t('common:authenticationTypes.digest') } },
  { value: 'hmac', label: 'HMAC' },
  { value: 'oauth1', label: 'OAuth 1.0' },
  { value: 'psk', get label() { return i18n.t('common:authenticationTypes.psk') } },
  { value: 'scram', label: 'SCRAM' },
  { value: 'ssh', label: 'SSH' },
]

// backend/apps/systems/crossing.py AUTHORIZATION_TYPES
export type AuthorizationType =
  | 'abac'
  | 'acl'
  | 'capability'
  | 'dac'
  | 'mac'
  | 'none'
  | 'pbac'
  | 'radac'
  | 'rbac'
  | 'rebac'

export const AUTHORIZATION_TYPES: LabeledValue<AuthorizationType>[] = [
  { value: 'none', get label() { return i18n.t('common:authorizationTypes.none') } },
  { value: 'rbac', label: 'RBAC' },
  { value: 'abac', label: 'ABAC' },
  { value: 'acl', label: 'ACL' },
  { value: 'mac', label: 'MAC' },
  { value: 'dac', label: 'DAC' },
  { value: 'pbac', label: 'PBAC' },
  { value: 'rebac', get label() { return i18n.t('common:authorizationTypes.rebac') } },
  { value: 'radac', label: 'RAdAC' },
  { value: 'capability', get label() { return i18n.t('common:authorizationTypes.capability') } },
]

// backend/apps/threats/serializers.py RISK_DOMAINS
export type RiskDomain =
  | 'security'
  | 'privacy'
  | 'operational'
  | 'financial'
  | 'compliance'
  | 'strategic'
  | 'reputational'
  | 'safety'
  | 'environmental'
  | 'supply-chain'
  | 'technical'
  | 'project'
  | 'ethical'
  | 'societal'
  | 'human-rights'
  | 'health'
  | 'legal'

export const RISK_DOMAINS: LabeledValue<RiskDomain>[] = [
  { value: 'security', get label() { return i18n.t('common:riskDomains.security') } },
  { value: 'privacy', get label() { return i18n.t('common:riskDomains.privacy') } },
  { value: 'safety', get label() { return i18n.t('common:riskDomains.safety') } },
  { value: 'operational', get label() { return i18n.t('common:riskDomains.operational') } },
  { value: 'financial', get label() { return i18n.t('common:riskDomains.financial') } },
  { value: 'compliance', get label() { return i18n.t('common:riskDomains.compliance') } },
  { value: 'legal', get label() { return i18n.t('common:riskDomains.legal') } },
  { value: 'strategic', get label() { return i18n.t('common:riskDomains.strategic') } },
  { value: 'reputational', get label() { return i18n.t('common:riskDomains.reputational') } },
  { value: 'environmental', get label() { return i18n.t('common:riskDomains.environmental') } },
  { value: 'supply-chain', get label() { return i18n.t('common:riskDomains.supplyChain') } },
  { value: 'technical', get label() { return i18n.t('common:riskDomains.technical') } },
  { value: 'project', get label() { return i18n.t('common:riskDomains.project') } },
  { value: 'ethical', get label() { return i18n.t('common:riskDomains.ethical') } },
  { value: 'societal', get label() { return i18n.t('common:riskDomains.societal') } },
  { value: 'human-rights', get label() { return i18n.t('common:riskDomains.humanRights') } },
  { value: 'health', get label() { return i18n.t('common:riskDomains.health') } },
]

// backend/apps/threats/serializers.py IMPACT_CATEGORIES
export type ImpactCategory =
  | 'confidentiality'
  | 'integrity'
  | 'availability'
  | 'financial'
  | 'reputation'
  | 'regulatory'
  | 'safety'
  | 'privacy'
  | 'operational'
  | 'strategic'
  | 'bias'
  | 'discrimination'
  | 'fairness'
  | 'human-rights'
  | 'environmental'
  | 'societal'
  | 'psychological'
  | 'physical'
  | 'health'

export const IMPACT_CATEGORIES: LabeledValue<ImpactCategory>[] = [
  { value: 'confidentiality', get label() { return i18n.t('common:impactCategories.confidentiality') } },
  { value: 'integrity', get label() { return i18n.t('common:impactCategories.integrity') } },
  { value: 'availability', get label() { return i18n.t('common:impactCategories.availability') } },
  { value: 'financial', get label() { return i18n.t('common:impactCategories.financial') } },
  { value: 'reputation', get label() { return i18n.t('common:impactCategories.reputation') } },
  { value: 'regulatory', get label() { return i18n.t('common:impactCategories.regulatory') } },
  { value: 'safety', get label() { return i18n.t('common:impactCategories.safety') } },
  { value: 'privacy', get label() { return i18n.t('common:impactCategories.privacy') } },
  { value: 'operational', get label() { return i18n.t('common:impactCategories.operational') } },
  { value: 'strategic', get label() { return i18n.t('common:impactCategories.strategic') } },
  { value: 'bias', get label() { return i18n.t('common:impactCategories.bias') } },
  { value: 'discrimination', get label() { return i18n.t('common:impactCategories.discrimination') } },
  { value: 'fairness', get label() { return i18n.t('common:impactCategories.fairness') } },
  { value: 'human-rights', get label() { return i18n.t('common:impactCategories.humanRights') } },
  { value: 'environmental', get label() { return i18n.t('common:impactCategories.environmental') } },
  { value: 'societal', get label() { return i18n.t('common:impactCategories.societal') } },
  { value: 'psychological', get label() { return i18n.t('common:impactCategories.psychological') } },
  { value: 'physical', get label() { return i18n.t('common:impactCategories.physical') } },
  { value: 'health', get label() { return i18n.t('common:impactCategories.health') } },
]

// backend/apps/threat_models/models.py METHODOLOGIES (custom names are also
// accepted by the API, so a model's list is typed as string[]).
export type Methodology =
  | 'STRIDE'
  | 'LINDDUN'
  | 'PASTA'
  | 'MAESTRO'
  | 'OWASP'
  | 'TRIKE'
  | 'VAST'
  | 'ATFAA'
  | 'attack-tree'

export const METHODOLOGIES: LabeledValue<Methodology>[] = [
  { value: 'STRIDE', label: 'STRIDE' },
  { value: 'LINDDUN', label: 'LINDDUN' },
  { value: 'PASTA', label: 'PASTA' },
  { value: 'MAESTRO', label: 'MAESTRO' },
  { value: 'OWASP', label: 'OWASP' },
  { value: 'TRIKE', label: 'TRIKE' },
  { value: 'VAST', label: 'VAST' },
  { value: 'ATFAA', label: 'ATFAA' },
  { value: 'attack-tree', get label() { return i18n.t('common:methodologies.attackTree') } },
]
export const DEFAULT_METHODOLOGIES: Methodology[] = ['STRIDE']

// backend/apps/threat_models/models.py LIFECYCLE_PHASES
export type LifecyclePhase =
  | 'design'
  | 'pre-build'
  | 'build'
  | 'post-build'
  | 'operations'
  | 'discovery'
  | 'decommission'

export const LIFECYCLE_PHASES: LabeledValue<LifecyclePhase>[] = [
  { value: 'design', get label() { return i18n.t('common:lifecyclePhases.design') } },
  { value: 'pre-build', get label() { return i18n.t('common:lifecyclePhases.preBuild') } },
  { value: 'build', get label() { return i18n.t('common:lifecyclePhases.build') } },
  { value: 'post-build', get label() { return i18n.t('common:lifecyclePhases.postBuild') } },
  { value: 'operations', get label() { return i18n.t('common:lifecyclePhases.operations') } },
  { value: 'discovery', get label() { return i18n.t('common:lifecyclePhases.discovery') } },
  { value: 'decommission', get label() { return i18n.t('common:lifecyclePhases.decommission') } },
]

// backend/apps/threat_models/models.py ASSUMPTION_TOPICS and Assumption.Validity
export type AssumptionTopic =
  | 'availability'
  | 'business'
  | 'compliance'
  | 'operational'
  | 'performance'
  | 'security'
  | 'technical'

export const ASSUMPTION_TOPICS: LabeledValue<AssumptionTopic>[] = [
  { value: 'security', get label() { return i18n.t('common:assumptionTopics.security') } },
  { value: 'technical', get label() { return i18n.t('common:assumptionTopics.technical') } },
  { value: 'business', get label() { return i18n.t('common:assumptionTopics.business') } },
  { value: 'compliance', get label() { return i18n.t('common:assumptionTopics.compliance') } },
  { value: 'operational', get label() { return i18n.t('common:assumptionTopics.operational') } },
  { value: 'availability', get label() { return i18n.t('common:assumptionTopics.availability') } },
  { value: 'performance', get label() { return i18n.t('common:assumptionTopics.performance') } },
]

export type AssumptionValidity = 'unverified' | 'verified' | 'invalid' | 'unknown'

export const ASSUMPTION_VALIDITY: LabeledValue<AssumptionValidity>[] = [
  { value: 'unverified', get label() { return i18n.t('common:assumptionValidity.unverified') } },
  { value: 'verified', get label() { return i18n.t('common:assumptionValidity.verified') } },
  { value: 'invalid', get label() { return i18n.t('common:assumptionValidity.invalid') } },
  { value: 'unknown', get label() { return i18n.t('common:assumptionValidity.unknown') } },
]

// backend/apps/threat_models/models.py BusinessObjective.Criticality
export type BusinessObjectiveCriticality = 'minimal' | 'low' | 'moderate' | 'high' | 'critical'

export const BUSINESS_OBJECTIVE_CRITICALITIES: LabeledValue<BusinessObjectiveCriticality>[] = [
  { value: 'minimal', get label() { return i18n.t('common:businessObjectiveCriticalities.minimal') } },
  { value: 'low', get label() { return i18n.t('common:businessObjectiveCriticalities.low') } },
  { value: 'moderate', get label() { return i18n.t('common:businessObjectiveCriticalities.moderate') } },
  { value: 'high', get label() { return i18n.t('common:businessObjectiveCriticalities.high') } },
  { value: 'critical', get label() { return i18n.t('common:businessObjectiveCriticalities.critical') } },
]

// backend/apps/threat_models/models.py MODEL_TYPES (Blueprint.model_types)
export type ModelType =
  | 'architecture'
  | 'behavioral'
  | 'conceptual'
  | 'data-flow'
  | 'deployment'
  | 'logical'
  | 'network'
  | 'operational'
  | 'physical'
  | 'process'

export const MODEL_TYPES: LabeledValue<ModelType>[] = [
  { value: 'data-flow', get label() { return i18n.t('common:modelTypes.dataFlow') } },
  { value: 'architecture', get label() { return i18n.t('common:modelTypes.architecture') } },
  { value: 'behavioral', get label() { return i18n.t('common:modelTypes.behavioral') } },
  { value: 'conceptual', get label() { return i18n.t('common:modelTypes.conceptual') } },
  { value: 'deployment', get label() { return i18n.t('common:modelTypes.deployment') } },
  { value: 'logical', get label() { return i18n.t('common:modelTypes.logical') } },
  { value: 'network', get label() { return i18n.t('common:modelTypes.network') } },
  { value: 'operational', get label() { return i18n.t('common:modelTypes.operational') } },
  { value: 'physical', get label() { return i18n.t('common:modelTypes.physical') } },
  { value: 'process', get label() { return i18n.t('common:modelTypes.process') } },
]

// backend/apps/threats/models.py ThreatIntent and ThreatAccessLevel
export type ThreatIntent = 'accidental' | 'opportunistic' | 'targeted' | 'persistent'
export const THREAT_INTENTS: LabeledValue<ThreatIntent>[] = [
  { value: 'accidental', get label() { return i18n.t('common:threatIntents.accidental') } },
  { value: 'opportunistic', get label() { return i18n.t('common:threatIntents.opportunistic') } },
  { value: 'targeted', get label() { return i18n.t('common:threatIntents.targeted') } },
  { value: 'persistent', get label() { return i18n.t('common:threatIntents.persistent') } },
]

export type ThreatAccessLevel = 'none' | 'external' | 'internal' | 'privileged' | 'physical'
export const THREAT_ACCESS_LEVELS: LabeledValue<ThreatAccessLevel>[] = [
  { value: 'none', get label() { return i18n.t('common:threatAccessLevels.none') } },
  { value: 'external', get label() { return i18n.t('common:threatAccessLevels.external') } },
  { value: 'internal', get label() { return i18n.t('common:threatAccessLevels.internal') } },
  { value: 'privileged', get label() { return i18n.t('common:threatAccessLevels.privileged') } },
  { value: 'physical', get label() { return i18n.t('common:threatAccessLevels.physical') } },
]

// Template Categories (freeform — labels for known slugs, auto-format for unknown)
export type TemplateCategory = string

const KNOWN_CATEGORY_LABELS: Record<string, string> = {
  get webApplication() {
    return i18n.t('common:knownCategoryLabels.webApplication')
  },
  get mobileApplication() {
    return i18n.t('common:knownCategoryLabels.mobileApplication')
  },
  get microservices() {
    return i18n.t('common:knownCategoryLabels.microservices')
  },
  get dataPipeline() {
    return i18n.t('common:knownCategoryLabels.dataPipeline')
  },
  get authentication() {
    return i18n.t('common:knownCategoryLabels.authentication')
  },
  get paymentProcessing() {
    return i18n.t('common:knownCategoryLabels.paymentProcessing')
  },
  get cloudInfrastructure() {
    return i18n.t('common:knownCategoryLabels.cloudInfrastructure')
  },
  get serverless() {
    return i18n.t('common:knownCategoryLabels.serverless')
  },
  ai: 'AI',
  get iot() {
    return i18n.t('common:knownCategoryLabels.iot')
  },
  api: 'API',
  get apiGateway() {
    return i18n.t('common:knownCategoryLabels.apiGateway')
  },
  get other() {
    return i18n.t('common:knownCategoryLabels.other')
  },
}

export function formatCategoryLabel(category: string): string {
  if (KNOWN_CATEGORY_LABELS[category]) {
    return KNOWN_CATEGORY_LABELS[category]
  }
  // Auto-format: split camelCase, hyphens, underscores → title case
  return category
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

// Data Sensitivity Tags — shared by DataAsset.data_sensitivity and edge dataClassification
// Aligned value set: edges classify what flows through them, assets classify what they contain
export type DataSensitivityTag = string

export const DATA_SENSITIVITY_TAG_CONFIG: Record<string, { label: string; description: string }> = {
  pii: { label: 'PII', get description() { return i18n.t('common:dataSensitivityTagConfig.piiDescription') } },
  phi: { label: 'PHI', get description() { return i18n.t('common:dataSensitivityTagConfig.phiDescription') } },
  fin: { get label() { return i18n.t('common:dataSensitivityTagConfig.fin') }, get description() { return i18n.t('common:dataSensitivityTagConfig.finDescription') } },
  ip: { label: 'IP', get description() { return i18n.t('common:dataSensitivityTagConfig.ipDescription') } },
  cred: { get label() { return i18n.t('common:dataSensitivityTagConfig.cred') }, get description() { return i18n.t('common:dataSensitivityTagConfig.credDescription') } },
  biz: { get label() { return i18n.t('common:dataSensitivityTagConfig.biz') }, get description() { return i18n.t('common:dataSensitivityTagConfig.bizDescription') } },
  gov: { get label() { return i18n.t('common:dataSensitivityTagConfig.gov') }, get description() { return i18n.t('common:dataSensitivityTagConfig.govDescription') } },
  pci: { label: 'PCI', get description() { return i18n.t('common:dataSensitivityTagConfig.pciDescription') } },
  op: { get label() { return i18n.t('common:dataSensitivityTagConfig.op') }, get description() { return i18n.t('common:dataSensitivityTagConfig.opDescription') } },
}

// DataClassification is the same tag set, used on edges
export type DataClassification = DataSensitivityTag
export const DATA_CLASSIFICATIONS: DataClassification[] = Object.keys(DATA_SENSITIVITY_TAG_CONFIG) as DataClassification[]

// Protocols for data flows
export type Protocol =
  | 'HTTP'
  | 'HTTPS'
  | 'gRPC'
  | 'WebSocket'
  | 'TCP'
  | 'UDP'
  | 'MQTT'
  | 'AMQP'
  | 'SQL'
  | 'Custom'

export const PROTOCOLS: Protocol[] = [
  'HTTP',
  'HTTPS',
  'gRPC',
  'WebSocket',
  'TCP',
  'UDP',
  'MQTT',
  'AMQP',
  'SQL',
  'Custom',
]

// Data Sensitivity for nodes
export type DataSensitivity = 'public' | 'internal' | 'confidential'

export const DATA_SENSITIVITY_CONFIG: Record<DataSensitivity, { label: string; color: string }> = {
  public: { get label() { return i18n.t('common:dataSensitivityConfig.public') }, color: '#22c55e' },
  internal: { get label() { return i18n.t('common:dataSensitivityConfig.internal') }, color: '#eab308' },
  confidential: { get label() { return i18n.t('common:dataSensitivityConfig.confidential') }, color: '#ef4444' },
}

// Diagram types
export type DiagramTypeValue = 'context' | 'level1' | 'level2'
export type ThreatFramework = 'stride' | 'linddun' | 'cia'

// Node types for DFD
// humanActor = external human entity (customer, admin, attacker)
// systemActor = external non-human system (third-party API, partner system)
// stickyNote and table carry no DFD semantics — they annotate the diagram and
// are excluded from threat analysis.
export type DiagramNodeType = 'process' | 'datastore' | 'humanActor' | 'systemActor' | 'trustZone' | 'systemScope' | 'stickyNote' | 'table'
