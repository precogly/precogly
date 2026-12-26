import type { Control } from '@/features/verifications/types/control'
import type { LibraryThreat, Threat, ThreatTarget } from '../types/threat'

export function makeTarget(type: ThreatTarget['type'], id: number, name = `${type} ${id}`): ThreatTarget {
  return { type, id, name, blueprintId: 1, nodeId: null, edgeId: null, dfdId: null, dfdName: null }
}

/** An open threat on nothing yet; its id and its number are the same. */
export function makeThreat(number: number, values: Partial<Threat> = {}): Threat {
  return {
    id: number,
    refId: `threat-${number}`,
    threatModel: 42,
    number,
    displayNumber: `T${number}`,
    threatLibrary: null,
    packName: null,
    name: `Threat ${number}`,
    description: '',
    wholeSystem: false,
    targets: [],
    triageStatus: 'open',
    decisionRationale: '',
    status: 'exposed',
    severity: '',
    likelihood: null,
    impact: null,
    shownSeverity: '',
    taxonomyEntries: [],
    actorPersona: null,
    actorPersonaName: null,
    threatActorText: '',
    intent: '',
    accessLevel: '',
    impactDescription: '',
    dataAtStake: [],
    businessObjectiveIds: [],
    threatSources: [],
    abuseCases: [],
    vulnerabilities: [],
    controls: [],
    requirement: null,
    flaggedAt: null,
    displayOrder: number,
    createdAt: '',
    updatedAt: '',
    ...values,
  }
}

export function makeLibraryThreat(id: number, name: string): LibraryThreat {
  return { id, key: `pack/${id}`, name, description: '', sourcePackName: 'Pack', taxonomyEntries: [] }
}

/** Only what the lists of controls read. */
export function makeControl(id: number, values: Partial<Control> = {}): Control {
  return {
    id,
    displayNumber: `C${id}`,
    name: `Control ${id}`,
    itemName: 'Checkout',
    status: 'proposed',
    countermeasureKey: null,
    ...values,
  } as Control
}
