/**
 * Files written for the CycloneDX 2.0 draft that Precogly 0.5 used, by its
 * guest editor or its server. The document is rewritten into the current
 * shape before it is read, so a save writes the current format.
 *
 * What the current draft has no field for stays where it was, as a property
 * the guest editor keeps.
 */

import i18n from '@/i18n'
import { PRECOGLY_DFD_MEDIA_TYPE, TAXONOMY_SLUG_TO_SPEC, THREAT_CATEGORIES } from './cyclonedx-spec.generated'
import { decodeCanvasContent, encodeCanvasContent } from './cyclonedx-canvas'
import {
  GUEST_CONTROL_FUNCTIONS_PROPERTY,
  GUEST_CONTROL_NATURE_PROPERTY,
  GUEST_CONTROL_NUMBER_PROPERTY,
  GUEST_NEXT_CONTROL_NUMBER_PROPERTY,
  GUEST_RISK_SCORE_PROPERTY,
} from './guest-properties'
import { computedSeverity, toSeverity } from './severity'

type JsonObject = Record<string, unknown>

export const olderDraftWarning = () => i18n.t('guest-editor:fileNotices.olderDraft')

const CONTROL_STATUSES: Record<string, string> = {
  verified: 'implemented',
  gap: 'recommended',
  waived: 'rejected',
  platform: 'proposed',
}

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function objects(value: unknown): JsonObject[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)]
}

function hasKey(node: unknown, key: string): boolean {
  if (Array.isArray(node)) return node.some((item) => hasKey(item, key))
  if (!isObject(node)) return false
  return key in node || Object.values(node).some((value) => hasKey(value, key))
}

export function isOlderDraft(document: JsonObject): boolean {
  return (
    (isObject(document.metadata) && 'component' in document.metadata) ||
    (isObject(document.threats) && 'scenarios' in document.threats) ||
    hasKey(document, 'bom-ref')
  )
}

function renameKey(node: unknown, from: string, to: string): void {
  if (Array.isArray(node)) {
    for (const item of node) renameKey(item, from, to)
  } else if (isObject(node)) {
    if (from in node) {
      node[to] = node[from]
      delete node[from]
    }
    for (const value of Object.values(node)) renameKey(value, from, to)
  }
}

function propertyList(entry: JsonObject): { name: string; value?: string }[] {
  return objects(entry.properties) as { name: string; value?: string }[]
}

function propertyValue(entry: JsonObject, name: string): string | undefined {
  return propertyList(entry).find((property) => property.name === name)?.value
}

function parsedProperty(entry: JsonObject, name: string): unknown[] {
  return propertyList(entry)
    .filter((property) => property.name === name)
    .flatMap((property) => {
      try {
        const value: unknown = JSON.parse(property.value ?? '')
        return Array.isArray(value) ? value : [value]
      } catch {
        return []
      }
    })
}

function setProperties(entry: JsonObject, properties: JsonObject[] | { name: string; value?: string }[]): void {
  if (properties.length > 0) entry.properties = properties
  else delete entry.properties
}

function removeProperties(entry: JsonObject, ...names: string[]): void {
  setProperties(entry, propertyList(entry).filter((property) => !names.includes(property.name)))
}

function addProperty(entry: JsonObject, name: string, value: string): void {
  setProperties(entry, [...propertyList(entry), { name, value }])
}

function renameProperty(entry: JsonObject, from: string, to: string): void {
  for (const property of propertyList(entry)) if (property.name === from) property.name = to
}

/** `"party-1"` becomes `{ "ref": "party-1" }`. */
function partyReference(entry: unknown, ...keys: string[]): void {
  if (!isObject(entry)) return
  for (const key of keys) {
    if (typeof entry[key] === 'string') entry[key] = { ref: entry[key] }
  }
}

function profileReferences(entry: JsonObject): void {
  if (Array.isArray(entry.dataProfiles)) {
    entry.dataProfiles = entry.dataProfiles.map((profile) => (typeof profile === 'string' ? { ref: profile } : profile))
  }
}

function upgradeCanvas(visualization: JsonObject): void {
  renameKey(visualization.data, 'bomRef', 'refId')
  const attachment = isObject(visualization.attachment) ? visualization.attachment : null
  if (attachment?.mediaType !== PRECOGLY_DFD_MEDIA_TYPE) return
  const canvas = decodeCanvasContent(attachment.content, attachment.encoding)
  if (!canvas) return
  renameKey(canvas, 'bom_ref', 'ref_id')
  attachment.content = encodeCanvasContent(canvas)
  attachment.encoding = 'base64'
}

/** The system moves from `metadata.component` to `definitions.components`. */
function upgradeSystem(document: JsonObject): void {
  const metadata = isObject(document.metadata) ? document.metadata : null
  if (!metadata || !isObject(metadata.component)) return
  const { parties, ...component } = metadata.component
  delete metadata.component
  const definitions = isObject(document.definitions) ? document.definitions : {}
  definitions.components = [component, ...objects(definitions.components)]
  if (objects(parties).length > 0) definitions.parties = [...objects(definitions.parties), ...objects(parties)]
  document.definitions = definitions
}

function upgradeActor(actor: JsonObject): void {
  const party = isObject(actor.party) ? actor.party : null
  if (!party || !isObject(party.persona)) return
  const persona = party.persona
  const text = propertyValue(actor, 'precogly:actor-text')
  const name = propertyValue(party, 'precogly:persona-name')
  if (name) {
    persona.label = name
    removeProperties(party, 'precogly:persona-name')
  } else if (text) {
    persona.label = text
    if (persona.description === text) delete persona.description
  }
}

function upgradeBlueprint(blueprint: JsonObject): void {
  for (const visualization of objects(blueprint.visualizations)) upgradeCanvas(visualization)
  for (const flow of objects(blueprint.flows)) profileReferences(flow)
  for (const dataSet of objects(blueprint.dataSets)) profileReferences(dataSet)
  for (const assumption of objects(blueprint.assumptions)) partyReference(assumption, 'owner')
  for (const actor of objects(blueprint.actors)) upgradeActor(actor)
  partyReference(blueprint.metadata, 'approver', 'reviewer')
}

function slug(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** v0.5 kept these on the scenario; they belong to the threat now. */
function moveToThreat(scenario: JsonObject, threat: JsonObject): void {
  const sources = parsedProperty(scenario, 'precogly:threat-sources')
  if (sources.length > 0) addProperty(threat, 'precogly:threat-sources', JSON.stringify(sources))

  for (const [name, key] of [
    ['precogly:business-objectives', 'relatedBusinessObjectives'],
    ['precogly:abuse-cases', 'abuseCases'],
  ]) {
    const refs = unique([...strings(threat[key]), ...strings(parsedProperty(scenario, name))])
    if (refs.length > 0) threat[key] = refs
  }

  const categories = objects(threat.categories)
  for (const entry of parsedProperty(scenario, 'precogly:instance-categories').filter(isObject)) {
    const taxonomy = TAXONOMY_SLUG_TO_SPEC[String(entry.taxonomy_slug ?? '').toLowerCase()]
    const category = [entry.external_id, entry.title].map(slug).find((value) => THREAT_CATEGORIES[taxonomy]?.includes(value))
    if (category) {
      if (!categories.some((item) => item.taxonomy === taxonomy && item.category === category)) categories.push({ taxonomy, category })
    } else {
      addProperty(threat, 'precogly:taxonomy', JSON.stringify(entry))
    }
  }
  if (categories.length > 0) threat.categories = categories

  removeProperties(
    scenario,
    'precogly:threat-status',
    'precogly:threat-sources',
    'precogly:business-objectives',
    'precogly:abuse-cases',
    'precogly:instance-categories'
  )
}

const IMPACT_CATEGORIES = [
  'financial', 'reputation', 'regulatory', 'safety', 'privacy', 'operational', 'strategic', 'discrimination',
  'fairness', 'human-rights', 'environmental', 'societal', 'psychological', 'physical', 'health',
]
/** Categories the current draft does not list are written as custom ones. */
function customImpactCategories(impacts: JsonObject[]): void {
  for (const factor of impacts.flatMap((impact) => objects(impact.factors))) {
    if (typeof factor.category === 'string' && !IMPACT_CATEGORIES.includes(factor.category)) {
      factor.category = { name: factor.category }
    }
  }
}

/** `affectedAssets`, `riskScore` and `impact` into the current fields. */
function upgradeScenario(scenario: JsonObject, threat: JsonObject, damageScenarios: JsonObject[]): void {
  renameKey(scenario, 'affectedAssets', 'affects')
  moveToThreat(scenario, threat)

  if (typeof scenario.description === 'string') {
    if (!threat.description) threat.description = scenario.description
    if (threat.description === scenario.description) delete scenario.description
  }

  const likelihood = isObject(scenario.likelihood) ? scenario.likelihood : null
  let impactLevel: unknown
  if (isObject(scenario.impact)) {
    const { description, ...impact } = scenario.impact
    customImpactCategories([impact])
    impactLevel = impact.level
    if (typeof description === 'string' && !propertyValue(scenario, 'precogly:impact-description')) {
      addProperty(scenario, 'precogly:impact-description', description)
    }
    const refId = `damage-${String(scenario.refId ?? damageScenarios.length + 1)}`
    damageScenarios.push({ refId, name: i18n.t('guest-editor:draftUpgrade.impact', { level: String(impact.level) }), impacts: [impact] })
    scenario.damageScenarios = [refId]
    delete scenario.impact
  }

  const riskScore = isObject(scenario.riskScore) ? scenario.riskScore : null
  if (riskScore) {
    const methodology = isObject(riskScore.methodology) ? riskScore.methodology.name : riskScore.methodology
    if (riskScore.score !== undefined || (methodology !== undefined && methodology !== 'manual')) {
      addProperty(scenario, GUEST_RISK_SCORE_PROPERTY, JSON.stringify(riskScore))
    }
    const level = toSeverity(riskScore.level)
    if (level && !computedSeverity(likelihood?.level, [impactLevel])) {
      removeProperties(threat, 'precogly:severity')
      addProperty(threat, 'precogly:severity', level)
    }
    delete scenario.riskScore
  }
}

/**
 * One scenario for each threat. v0.5 shared a library threat between
 * scenarios, so the second and later ones get their own copy.
 */
function upgradeThreats(document: JsonObject): void {
  const section = isObject(document.threats) ? document.threats : null
  if (!section) return
  const scenarios = objects(section.scenarios)
  delete section.scenarios
  const threats = objects(section.threats)
  const threatsByRef = new Map(threats.map((threat) => [String(threat.refId), threat]))
  const originals = new Map(threats.map((threat) => [String(threat.refId), JSON.stringify(threat)]))
  const controls = objects(document.controls)
  const mitigatedScenarios = new Map(controls.map((control) => [String(control.refId), strings(parsedProperty(control, 'precogly:mitigates'))]))

  const copiesByThreat = new Map<string, string[]>()
  const threatByScenario = new Map<string, string>()
  const allThreats: JsonObject[] = []
  const damageScenarios: JsonObject[] = []

  for (const scenario of scenarios) {
    const refs = strings(scenario.threats)
    const original = originals.get(refs[0] ?? '')
    if (refs.length !== 1 || original === undefined) {
      const shared = threatsByRef.get(refs[0] ?? '')
      upgradeScenario(scenario, shared ?? {}, damageScenarios)
      continue
    }
    const copies = copiesByThreat.get(refs[0]) ?? []
    let threat = threatsByRef.get(refs[0])!
    if (copies.length > 0) {
      threat = JSON.parse(original) as JsonObject
      let number = copies.length + 1
      while (threatsByRef.has(`${refs[0]}-${number}`)) number += 1
      threat.refId = `${refs[0]}-${number}`
      threatsByRef.set(String(threat.refId), threat)
    }
    const threatRef = String(threat.refId)
    copiesByThreat.set(refs[0], [...copies, threatRef])
    threatByScenario.set(String(scenario.refId), threatRef)
    allThreats.push(threat)
    if (typeof scenario.name === 'string') threat.name = scenario.name
    scenario.threats = [threatRef]

    const mitigations = controls
      .map((control) => String(control.refId))
      .filter((controlRef) => {
        const mitigated = mitigatedScenarios.get(controlRef) ?? []
        return mitigated.length > 0 ? mitigated.includes(String(scenario.refId)) : strings(threat.mitigations).includes(controlRef)
      })
    if (mitigations.length > 0) threat.mitigations = mitigations
    else delete threat.mitigations

    upgradeScenario(scenario, threat, damageScenarios)
  }

  // The earliest files repeat the targets on the threat.
  const scenarioTargets = new Set(scenarios.filter((scenario) => strings(scenario.affects).length > 0).flatMap((scenario) => strings(scenario.threats)))
  for (const threat of [...allThreats, ...threats]) {
    if (!('affectedAssets' in threat)) continue
    if (!scenarioTargets.has(String(threat.refId))) threat.affects = threat.affectedAssets
    delete threat.affectedAssets
  }

  const unused = threats.filter((threat) => !allThreats.includes(threat))
  const written = [...allThreats, ...unused]
  if (written.length > 0) section.threats = written
  if (scenarios.length > 0) section.threatScenarios = scenarios

  const threatRef = (ref: string) => threatByScenario.get(ref) ?? ref
  for (const boundary of objects(section.trustBoundaries)) {
    if (Array.isArray(boundary.threatsAtBoundary)) boundary.threatsAtBoundary = strings(boundary.threatsAtBoundary).map(threatRef)
  }
  for (const abuseCase of objects(section.abuseCases)) {
    if (Array.isArray(abuseCase.realizes)) {
      abuseCase.realizes = unique(strings(abuseCase.realizes).flatMap((ref) => copiesByThreat.get(ref) ?? [ref]))
    }
  }
  for (const risk of objects(isObject(document.risks) ? document.risks.risks : [])) {
    if (Array.isArray(risk.relatedThreats)) risk.relatedThreats = unique(strings(risk.relatedThreats).map(threatRef))
  }
  if (damageScenarios.length > 0) {
    const risks = isObject(document.risks) ? document.risks : {}
    risks.damageScenarios = [...objects(risks.damageScenarios), ...damageScenarios]
    document.risks = risks
  }
}

function upgradeControl(control: JsonObject): void {
  const status = isObject(control.status) ? String(control.status.name ?? '') : String(control.status ?? '')
  if (CONTROL_STATUSES[status]) control.status = CONTROL_STATUSES[status]
  partyReference(control, 'owner')

  // Files of the earliest guest editor give one function as plain text.
  for (const property of propertyList(control)) {
    if (property.name === 'precogly:control-functions' && property.value && !property.value.startsWith('[')) {
      property.value = JSON.stringify([property.value])
    }
  }
  if (control.category === undefined) {
    const first = strings(parsedProperty(control, 'precogly:control-functions'))[0]
    if (first) control.category = first
  }
  renameProperty(control, 'precogly:number', GUEST_CONTROL_NUMBER_PROPERTY)
  renameProperty(control, 'precogly:control-functions', GUEST_CONTROL_FUNCTIONS_PROPERTY)
  renameProperty(control, 'precogly:control-nature', GUEST_CONTROL_NATURE_PROPERTY)
  removeProperties(control, 'precogly:mitigates')
}

const RISK_DOMAINS: Record<string, string> = { compliance: 'regulatory', reputational: 'reputation' }
const TREATED_STATUSES = ['mitigated', 'accepted', 'transferred']

function upgradeRisks(document: JsonObject): void {
  for (const risk of objects(isObject(document.risks) ? document.risks.risks : [])) {
    partyReference(risk, 'owner')
    for (const domain of objects(risk.domains)) domain.type = RISK_DOMAINS[String(domain.type)] ?? domain.type
    const status = isObject(risk.status) ? String(risk.status.name) : String(risk.status)
    if (TREATED_STATUSES.includes(status)) risk.status = 'treated'
    for (const rating of [risk.inherentRisk, risk.residualRisk, risk.targetRisk]) {
      if (!isObject(rating)) continue
      if (isObject(rating.impact)) rating.impacts = [rating.impact]
      delete rating.impact
      customImpactCategories(objects(rating.impacts))
      if (isObject(rating.score) && rating.score.level === 'info') rating.score.level = 'negligible'
    }
    for (const response of objects(risk.responses)) {
      partyReference(response, 'owner')
      if (response.strategy === 'transfer') response.strategy = 'share'
      if (response.status === 'verified') response.status = 'implemented'
    }
  }
}

/** Rewrite the parsed file in place. */
export function upgradeOlderDraft(document: JsonObject): void {
  renameKey(document, 'bom-ref', 'refId')
  upgradeSystem(document)
  for (const blueprint of objects(document.blueprints)) upgradeBlueprint(blueprint)
  upgradeThreats(document)
  for (const control of objects(document.controls)) upgradeControl(control)
  upgradeRisks(document)
  renameProperty(document, 'precogly:next-countermeasure-number', GUEST_NEXT_CONTROL_NUMBER_PROPERTY)
}
