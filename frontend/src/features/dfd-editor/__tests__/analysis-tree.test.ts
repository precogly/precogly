import { describe, it, expect } from 'vitest'
import {
  buildAnalysisTree,
  initialAnalysisSelection,
  type AnalysisTreeInput,
} from '../components/threat-analysis/hierarchy-utils'
import { makeTarget, makeThreat } from '@/features/threat-models/__tests__/threat-fixtures'
import type { Threat, ThreatTarget } from '@/features/threat-models/types/threat'

function threat(number: number, targets: ThreatTarget[], options: Partial<Threat> = {}) {
  return makeThreat(number, { wholeSystem: targets.length === 0, targets, ...options })
}

const target = makeTarget

const baseInput: AnalysisTreeInput = {
  blueprints: [{ id: 1, name: 'Main' }],
  zones: [
    { id: 10, name: 'Control Network', blueprint: 1, parent: null, zoneType: 'network' },
    { id: 11, name: 'PLC rack', blueprint: 1, parent: 10, zoneType: 'physical' },
  ],
  components: [
    { id: 100, name: 'PLC', blueprint: 1, zone: 11, parentComponent: null },
    { id: 101, name: 'Field sensor', blueprint: 1, zone: 10, parentComponent: null },
    { id: 102, name: 'Historian', blueprint: 1, zone: null, parentComponent: null },
    { id: 103, name: 'Historian DB', blueprint: 1, zone: null, parentComponent: 102 },
  ],
  flows: [{ id: 200, blueprint: 1, label: 'Control signals' }],
  boundaries: [{ id: 300, blueprint: 1, label: '', zoneAName: 'Control Network', zoneBName: 'DMZ' }],
  threats: [],
}

describe('buildAnalysisTree', () => {
  it('nests zones by parent, components in their zone, and components under their parent component', () => {
    const { root, byKey } = buildAnalysisTree(baseInput)

    expect(root.kind).toBe('system')
    expect(root.children.map((node) => node.key)).toEqual([
      'zone-10',
      'component-102',
      'flows-1',
      'boundaries-1',
    ])

    const controlNetwork = byKey.get('zone-10')!
    expect(controlNetwork.children.map((node) => node.key)).toEqual(['zone-11', 'component-101'])
    expect(byKey.get('zone-11')!.children.map((node) => node.key)).toEqual(['component-100'])
    expect(byKey.get('zone-11')!.depth).toBe(2)

    const historian = byKey.get('component-102')!
    expect(historian.children.map((node) => node.key)).toEqual(['component-103'])

    expect(byKey.get('flows-1')!.selection).toBeNull()
    expect(byKey.get('flow-200')!.label).toBe('Control signals')
    expect(byKey.get('boundary-300')!.label).toBe('Control Network | DMZ')
  })

  it('shows the blueprint level only when the model has more than one blueprint', () => {
    const single = buildAnalysisTree(baseInput)
    expect(single.root.children.some((node) => node.kind === 'blueprint')).toBe(false)

    const two = buildAnalysisTree({
      ...baseInput,
      blueprints: [
        { id: 1, name: 'Main', displayOrder: 0 },
        { id: 2, name: 'Second', displayOrder: 1 },
      ],
      components: [...baseInput.components, { id: 104, name: 'Other', blueprint: 2, zone: null, parentComponent: null }],
    })
    expect(two.root.children.map((node) => node.key)).toEqual(['blueprint-1', 'blueprint-2'])
    expect(two.byKey.get('blueprint-2')!.children.map((node) => node.key)).toEqual(['component-104'])
    expect(two.byKey.get('blueprint-1')!.children.map((node) => node.key)).toContain('zone-10')
  })

  it('places whole-system threats on the System root and counts the whole model there', () => {
    const { root, byKey } = buildAnalysisTree({
      ...baseInput,
      threats: [threat(1, []), threat(2, [target('component', 100)])],
    })
    expect(root.directThreatIds).toEqual(new Set([1]))
    expect(root.counts.total).toBe(2)
    expect(root.subtreeThreatIds).toEqual(new Set([1, 2]))
    expect(byKey.get('component-100')!.counts.total).toBe(1)
  })

  it('keeps a parent\'s own count apart from its subtree total, the pair its row prints', () => {
    const { byKey } = buildAnalysisTree({
      ...baseInput,
      threats: [
        threat(1, [target('component', 102)]),
        threat(2, [target('component', 103)]),
        threat(3, [target('component', 103)]),
      ],
    })
    const historian = byKey.get('component-102')!
    expect(historian.directThreatIds.size).toBe(1)
    expect(historian.counts.total).toBe(3)
    expect(byKey.get('component-103')!.directThreatIds.size).toBe(2)
  })

  it('counts a shared threat once at every level above its targets', () => {
    const shared = threat(7, [target('component', 100), target('flow', 200), target('zone', 10)], { status: 'exposed' })
    const plcOnly = threat(9, [target('component', 100)], { status: 'mitigated' })
    const { byKey } = buildAnalysisTree({ ...baseInput, threats: [shared, plcOnly] })

    expect(byKey.get('component-100')!.counts).toEqual({ total: 2, exposed: 1, beingAddressed: 0, mitigated: 1 })
    expect(byKey.get('flow-200')!.counts.total).toBe(1)
    // The zone holds T7 directly and through the PLC: still one.
    const zone = byKey.get('zone-10')!
    expect(zone.directThreatIds).toEqual(new Set([7]))
    expect(zone.counts).toEqual({ total: 2, exposed: 1, beingAddressed: 0, mitigated: 1 })
    expect(byKey.get('flows-1')!.counts.total).toBe(1)
  })

  it('leaves triaged threats out of the counts', () => {
    const { byKey } = buildAnalysisTree({
      ...baseInput,
      threats: [threat(3, [target('component', 100)], { triageStatus: 'accept' })],
    })
    expect(byKey.get('component-100')!.counts.total).toBe(0)
  })

  it('does not loop on a parent cycle', () => {
    const { byKey } = buildAnalysisTree({
      ...baseInput,
      zones: [
        { id: 1, name: 'A', blueprint: 1, parent: 2 },
        { id: 2, name: 'B', blueprint: 1, parent: 1 },
      ],
      components: [],
    })
    expect(byKey.has('zone-1')).toBe(true)
    expect(byKey.has('zone-2')).toBe(true)
  })
})

describe('initialAnalysisSelection', () => {
  it('starts on the system when it has whole-system threats', () => {
    const { root } = buildAnalysisTree({ ...baseInput, threats: [threat(1, []), threat(2, [target('component', 101)])] })
    expect(initialAnalysisSelection(root)).toEqual({ kind: 'system' })
  })

  it('else starts on the first component in tree order with a threat on it', () => {
    const { root } = buildAnalysisTree({
      ...baseInput,
      threats: [threat(1, [target('component', 102)]), threat(2, [target('component', 100)]), threat(3, [target('flow', 200)])],
    })
    // PLC (100) sits in zone 11 inside zone 10, which comes before the Historian (102).
    expect(initialAnalysisSelection(root)).toEqual({ kind: 'target', type: 'component', id: 100 })
  })

  it('falls back to another row with a threat, then to the system', () => {
    const withFlowThreat = buildAnalysisTree({ ...baseInput, threats: [threat(1, [target('flow', 200)])] })
    expect(initialAnalysisSelection(withFlowThreat.root)).toEqual({ kind: 'target', type: 'flow', id: 200 })

    const withoutThreats = buildAnalysisTree(baseInput)
    expect(initialAnalysisSelection(withoutThreats.root)).toEqual({ kind: 'system' })
  })

  it('ignores triaged threats, which the tree does not count', () => {
    const { root } = buildAnalysisTree({
      ...baseInput,
      threats: [threat(1, [target('component', 100)], { triageStatus: 'accept' }), threat(2, [target('component', 101)])],
    })
    expect(initialAnalysisSelection(root)).toEqual({ kind: 'target', type: 'component', id: 101 })
  })
})
