import { describe, expect, it } from 'vitest'
import type { DiagramEdge, DiagramNode } from '../types'
import {
  TERRAIN_SCALE,
  buildTerrainLayout,
  summarizeThreats,
} from '../components/terrain-view/terrain-layout'

function node(partial: Partial<DiagramNode> & Pick<DiagramNode, 'id' | 'type'>): DiagramNode {
  return {
    position: { x: 0, y: 0 },
    data: { label: partial.id },
    ...partial,
  } as DiagramNode
}

const nodes: DiagramNode[] = [
  node({ id: 'dmz', type: 'trustZone', position: { x: 0, y: 0 }, style: { width: 400, height: 300 }, data: { label: 'DMZ', trustLevel: 20 } }),
  node({ id: 'core', type: 'trustZone', parentId: 'dmz', position: { x: 50, y: 50 }, style: { width: 200, height: 150 }, data: { label: 'Core', trustLevel: 90 } }),
  node({ id: 'web', type: 'process', parentId: 'dmz', position: { x: 300, y: 200 }, style: { width: 80, height: 80 } }),
  node({ id: 'db', type: 'datastore', parentId: 'core', position: { x: 20, y: 20 }, style: { width: 100, height: 50 } }),
  node({ id: 'user', type: 'humanActor', position: { x: -300, y: 0 }, style: { width: 60, height: 80 } }),
  node({ id: 'note', type: 'stickyNote', position: { x: 0, y: 0 } }),
]

const edges: DiagramEdge[] = [
  { id: 'f1', source: 'user', target: 'web', type: 'dataFlow', data: { label: 'HTTPS', encrypted: true } },
  { id: 'f2', source: 'web', target: 'db', type: 'dataFlow', data: { label: 'SQL' } },
  { id: 'f3', source: 'web', target: 'db', type: 'dataFlow', data: { label: 'SQL 2' } },
  { id: 'b1', source: 'dmz', target: 'core', type: 'trustBoundary', data: {} },
]

describe('buildTerrainLayout', () => {
  const layout = buildTerrainLayout(nodes, edges)

  it('stacks a nested zone on top of its parent, taller for higher trust', () => {
    const dmz = layout.zones.find((zone) => zone.id === 'dmz')!
    const core = layout.zones.find((zone) => zone.id === 'core')!
    expect(dmz.base).toBe(0)
    expect(core.base).toBeCloseTo(dmz.height)
    expect(core.height).toBeGreaterThan(dmz.height)
  })

  it('places components on the terrace of the innermost container, in absolute coordinates', () => {
    const core = layout.zones.find((zone) => zone.id === 'core')!
    const db = layout.components.find((component) => component.id === 'db')!
    expect(db.elevation).toBeCloseTo(core.base + core.height)
    // dmz(0) + core(50) + db(20) + half width(50)
    expect(db.x).toBeCloseTo(120 * TERRAIN_SCALE)
    expect(db.zoneId).toBe('core')
    expect(layout.components.find((component) => component.id === 'user')!.elevation).toBe(0)
  })

  it('skips annotations and boundary edges', () => {
    expect(layout.components.map((component) => component.id)).not.toContain('note')
    expect(layout.flows.map((flow) => flow.id)).toEqual(['f1', 'f2', 'f3'])
  })

  it('marks flows that cross a trust boundary and fans out parallel flows', () => {
    const [f1, f2, f3] = layout.flows
    expect(f1.crossesBoundary).toBe(true)
    expect(f1.encrypted).toBe(true)
    expect(f2.crossesBoundary).toBe(true)
    expect(f3.control).not.toEqual(f2.control)
    expect(f2.apex[1]).toBeGreaterThan(Math.max(f2.start[1], f2.end[1]))
  })
})

describe('component icons', () => {
  it('looks up the icon by technology, then by componentRef, like the 2D nodes', () => {
    const iconNodes: DiagramNode[] = [
      node({ id: 'a', type: 'process', data: { label: 'a', technology: 'aws-lambda' } }),
      node({ id: 'b', type: 'datastore', data: { label: 'b', componentRef: 'dynamodb' } }),
      node({ id: 'c', type: 'process', data: { label: 'c' } }),
    ]
    const icons: Record<string, string> = { 'aws-lambda': '<svg id="lambda"/>', dynamodb: '<svg id="ddb"/>' }
    const layout = buildTerrainLayout(iconNodes, [], new Map(), (value) => (value ? (icons[value] ?? null) : null))
    expect(layout.components.map((component) => component.iconSvg)).toEqual([
      '<svg id="lambda"/>',
      '<svg id="ddb"/>',
      null,
    ])
  })
})

describe('zone colours', () => {
  it('tints a zone by its trust level, unless it has a colour of its own', () => {
    const zones: DiagramNode[] = [
      node({ id: 'untrusted', type: 'trustZone', data: { label: 'Internet', trustLevel: 10 } }),
      node({ id: 'restricted', type: 'trustZone', data: { label: 'Vault', trustLevel: 90 } }),
      node({ id: 'picked', type: 'trustZone', data: { label: 'Picked', trustLevel: 90, zoneColor: '#8b5cf6' } }),
      node({ id: 'plain', type: 'trustZone', data: { label: 'Plain' } }),
    ]
    const layout = buildTerrainLayout(zones, [])
    const color = (id: string) => layout.zones.find((zone) => zone.id === id)!.color
    expect(color('untrusted')).toBe('#ef4444')
    expect(color('restricted')).toBe('#14b8a6')
    expect(color('picked')).toBe('#8b5cf6')
    expect(color('plain')).toBe('#22c55e')
  })
})

describe('summarizeThreats', () => {
  it('counts threats per target and keeps the worst level', () => {
    const summaries = summarizeThreats([
      { level: 'low', targets: [{ id: 'web' }, { id: 'f1' }] },
      { level: 'critical', targets: [{ id: 'web' }] },
    ])
    expect(summaries.get('web')).toEqual({ count: 2, maxLevel: 'critical' })
    expect(summaries.get('f1')).toEqual({ count: 1, maxLevel: 'low' })
  })
})

describe('nesting', () => {
  it('records the parent of each zone and the container of each component', () => {
    const { zones, components } = buildTerrainLayout(nodes, edges)
    expect(zones.find((zone) => zone.id === 'core')!.parentId).toBe('dmz')
    expect(zones.find((zone) => zone.id === 'dmz')!.parentId).toBeNull()
    expect(components.find((component) => component.id === 'db')).toMatchObject({ containerId: 'core', hasChildren: false })
    expect(components.find((component) => component.id === 'user')!.containerId).toBeNull()
  })
})
