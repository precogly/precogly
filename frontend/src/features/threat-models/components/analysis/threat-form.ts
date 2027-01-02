import i18n from '@/i18n'
import type { Severity } from '@/types/severity'
import { RATIONALE_REQUIRED_STATUSES, type TriageStatus } from '@/types/triage'
import type { ThreatAccessLevel, ThreatIntent } from '@/types/domain'
import type { TargetRef, Threat, ThreatInput, Vulnerability } from '../../types/threat'

/** Scores 1 to 5, as the server keeps them. */
export const likelihoodLabels = () => [
  i18n.t('threat-models:likelihoodLevels.veryLow'),
  i18n.t('threat-models:likelihoodLevels.low'),
  i18n.t('threat-models:likelihoodLevels.medium'),
  i18n.t('threat-models:likelihoodLevels.high'),
  i18n.t('threat-models:likelihoodLevels.certain'),
]
export const impactLabels = () => [
  i18n.t('threat-models:impactLevels.negligible'),
  i18n.t('threat-models:impactLevels.low'),
  i18n.t('threat-models:impactLevels.moderate'),
  i18n.t('threat-models:impactLevels.major'),
  i18n.t('threat-models:impactLevels.catastrophic'),
]

/** The bands of backend/apps/threats/severity.py: the highest score of each. */
const BANDS: Array<[number, Severity]> = [
  [2, 'negligible'],
  [6, 'low'],
  [12, 'medium'],
  [19, 'high'],
  [25, 'critical'],
]

/** Null unless both are set: then the severity box is free. */
export function severityFrom(likelihood: number | null, impact: number | null): Severity | null {
  if (likelihood === null || impact === null) return null
  return BANDS.find(([highest]) => likelihood * impact <= highest)?.[1] ?? 'critical'
}

export interface ThreatFormValues {
  name: string
  description: string
  wholeSystem: boolean
  targets: TargetRef[]
  severity: Severity | ''
  taxonomyEntryIds: number[]
  triageStatus: TriageStatus
  decisionRationale: string
  likelihood: number | null
  impact: number | null
  impactDescription: string
  actorPersona: number | null
  threatActorText: string
  intent: ThreatIntent | ''
  accessLevel: ThreatAccessLevel | ''
  dataAtStake: number[]
  businessObjectiveIds: number[]
  threatSourceIds: number[]
  vulnerabilities: Vulnerability[]
}

export const NEW_THREAT: ThreatFormValues = {
  name: '',
  description: '',
  wholeSystem: false,
  targets: [],
  severity: '',
  taxonomyEntryIds: [],
  triageStatus: 'open',
  decisionRationale: '',
  likelihood: null,
  impact: null,
  impactDescription: '',
  actorPersona: null,
  threatActorText: '',
  intent: '',
  accessLevel: '',
  dataAtStake: [],
  businessObjectiveIds: [],
  threatSourceIds: [],
  vulnerabilities: [],
}

export function valuesOf(threat: Threat): ThreatFormValues {
  return {
    name: threat.name,
    description: threat.description,
    wholeSystem: threat.wholeSystem,
    targets: threat.targets.map(({ type, id }) => ({ type, id })),
    severity: threat.severity,
    taxonomyEntryIds: threat.taxonomyEntries.flatMap(({ id }) => (id === undefined ? [] : [id])),
    triageStatus: threat.triageStatus,
    decisionRationale: threat.decisionRationale,
    likelihood: threat.likelihood,
    impact: threat.impact,
    impactDescription: threat.impactDescription,
    actorPersona: threat.actorPersona,
    threatActorText: threat.threatActorText,
    intent: threat.intent,
    accessLevel: threat.accessLevel,
    dataAtStake: threat.dataAtStake,
    businessObjectiveIds: threat.businessObjectiveIds,
    threatSourceIds: threat.threatSources.map(({ id }) => id),
    vulnerabilities: threat.vulnerabilities,
  }
}

function tidied(values: ThreatFormValues): ThreatFormValues {
  return {
    ...values,
    name: values.name.trim(),
    description: values.description.trim(),
    decisionRationale: values.triageStatus === 'open' ? '' : values.decisionRationale.trim(),
    targets: values.wholeSystem ? [] : values.targets,
    vulnerabilities: values.vulnerabilities.filter(({ vulnerabilityId }) => vulnerabilityId.trim()),
  }
}

/** Everything for a new threat; for an edit, only what changed, so two people
 *  who edit different fields don't undo each other. */
export function inputOf(values: ThreatFormValues, before?: ThreatFormValues): ThreatInput {
  const now = tidied(values)
  if (!before) return now
  const changed = Object.entries(now).filter(
    ([field, value]) =>
      JSON.stringify(value) !== JSON.stringify(before[field as keyof ThreatFormValues])
  )
  const input: ThreatInput = Object.fromEntries(changed)
  // The place is one thing: the server reads both parts together.
  if ('targets' in input || 'wholeSystem' in input) {
    input.targets = now.targets
    input.wholeSystem = now.wholeSystem
  }
  // As is the attacker: a persona or a text, never both.
  if ('actorPersona' in input || 'threatActorText' in input) {
    input.actorPersona = now.actorPersona
    input.threatActorText = now.threatActorText
  }
  return input
}

export function hasPlace(values: Pick<ThreatFormValues, 'wholeSystem' | 'targets'>): boolean {
  return values.wholeSystem || values.targets.length > 0
}

/** Setting a threat aside takes a reason before a version can be attested. */
export function lacksRationale(
  threat: Pick<ThreatFormValues, 'triageStatus' | 'decisionRationale'>
): boolean {
  return RATIONALE_REQUIRED_STATUSES.includes(threat.triageStatus) && !threat.decisionRationale.trim()
}

/** How many of the optional details are filled in, for the collapsed heading. */
export function countDetails(values: ThreatFormValues): number {
  return [
    values.likelihood !== null,
    values.impact !== null,
    values.impactDescription,
    values.actorPersona !== null || values.threatActorText,
    values.intent,
    values.accessLevel,
    values.dataAtStake.length,
    values.businessObjectiveIds.length,
    values.threatSourceIds.length,
    values.vulnerabilities.length,
  ].filter(Boolean).length
}
