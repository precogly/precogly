import { describe, expect, it } from 'vitest'
import type { DiagramEdge, DiagramNode } from '../types'
import { buildTerrainLayout } from '../components/terrain-view/terrain-layout'
import { buildCastleLayout, gatePosition } from '../components/terrain-view/castle/castle-layout'
import { fireLevel, summarizeFires } from '../components/terrain-view/castle/fire-level'

function node(partial: Partial<DiagramNode> & Pick<DiagramNode, 'id' | 'type'>): DiagramNode {
  return { position: { x: 0, y: 0 }, data: { label: partial.id }, ...partial } as DiagramNode
}

const component = { width: 80, height: 80 }
const nodes: DiagramNode[] = [
  node({ id: 'dmz', type: 'trustZone', style: { width: 400, height: 400 }, data: { label: 'DMZ', trustLevel: 20 } }),
  node({ id: 'internal', type: 'trustZone', position: { x: 600, y: 0 }, style: { width: 900, height: 600 }, data: { label: 'Internal', trustLevel: 50 } }),
  node({ id: 'vault', type: 'trustZone', parentId: 'internal', position: { x: 450, y: 50 }, style: { width: 400, height: 400 }, data: { label: 'Vault', trustLevel: 90 } }),
  node({ id: 'user', type: 'humanActor', position: { x: -400, y: 150 }, style: component }),
  node({ id: 'web', type: 'process', parentId: 'dmz', position: { x: 150, y: 150 }, style: component }),
  node({ id: 'app', type: 'process', parentId: 'internal', position: { x: 100, y: 150 }, style: component }),
  node({ id: 'db', type: 'datastore', parentId: 'vault', position: { x: 150, y: 100 }, style: component }),
]
const edges: DiagramEdge[] = [
  { id: 'browse', source: 'user', target: 'web', type: 'dataFlow', data: { label: 'Browse', encrypted: true } },
  { id: 'store', source: 'web', target: 'db', type: 'dataFlow', data: { label: 'Store' } },
  { id: 'read', source: 'db', target: 'app', type: 'dataFlow', data: { label: 'Read' } },
  { id: 'read2', source: 'db', target: 'app', type: 'dataFlow', data: { label: 'Read again' } },
]

const terrain = buildTerrainLayout(nodes, edges)
const layout = buildCastleLayout(terrain)
const castle = (id: string) => layout.zones.find((candidate) => candidate.zone.id === id)!
const gatesOf = (id: string, flowId: string) => castle(id).gates.filter((gate) => gate.flowId === flowId && !gate.tunnel)

describe('buildCastleLayout', () => {
  it('gives higher trust a higher wall and nested zones a higher floor', () => {
    expect(castle('vault').wallHeight).toBeGreaterThan(castle('internal').wallHeight)
    expect(castle('internal').wallHeight).toBeGreaterThan(castle('dmz').wallHeight)
    expect(castle('vault').floor).toBeGreaterThan(castle('internal').floor)
  })

  it('puts one gate in every wall a flow crosses, and none elsewhere', () => {
    expect(gatesOf('dmz', 'browse')).toHaveLength(1)
    expect(gatesOf('internal', 'browse')).toHaveLength(0)
    expect(gatesOf('dmz', 'store')).toHaveLength(1)
    expect(gatesOf('internal', 'store')).toHaveLength(1)
    expect(gatesOf('vault', 'store')).toHaveLength(1)
    expect(gatesOf('vault', 'read')).toHaveLength(1)
    expect(gatesOf('internal', 'read')).toHaveLength(0)
  })

  it('runs each road from source to target, through its gates', () => {
    for (const road of layout.roads) {
      const [sourceId, targetId] = [road.flow.sourceId, road.flow.targetId]
      const source = terrain.components.find((candidate) => candidate.id === sourceId)!
      const target = terrain.components.find((candidate) => candidate.id === targetId)!
      expect(road.points[0][0]).toBeCloseTo(source.x)
      expect(road.points[0][2]).toBeCloseTo(source.z)
      expect(road.points.at(-1)![0]).toBeCloseTo(target.x)
      expect(road.points.at(-1)![2]).toBeCloseTo(target.z)
      for (const { zone, gates } of layout.zones) {
        for (const gate of gates.filter((candidate) => candidate.flowId === road.flow.id)) {
          const [x, z] = gatePosition(zone, gate.side, gate.at)
          expect(Math.min(...road.points.map((point) => Math.hypot(point[0] - x, point[2] - z)))).toBeLessThan(0.3)
        }
      }
    }
  })

  it('keeps gates that share a wall apart', () => {
    const read = gatesOf('vault', 'read')[0]
    const again = gatesOf('vault', 'read2')[0]
    expect(read.side === again.side ? Math.abs(read.at - again.at) : Infinity).toBeGreaterThan(0.3)
  })

  it('never hides the point that carries the label and the fire', () => {
    for (const road of layout.roads) expect(road.hidden[road.middle]).toBe(false)
  })
})

describe('fire levels', () => {
  it('grows with the number of open threats and is capped', () => {
    const levels = [0, 1, 2, 4, 7, 50].map((open) => fireLevel(open, 0))
    expect(levels).toEqual([0, 2, 3, 4, 5, 5])
  })

  it('only smokes while every threat is being mitigated', () => {
    expect(fireLevel(0, 9)).toBe(1)
    expect(fireLevel(1, 9)).toBe(2)
  })

  it('counts per element and ignores threats that are dealt with', () => {
    const fires = summarizeFires([
      { status: 'open', targetIds: ['web', 'browse'] },
      { status: 'open', targetIds: ['web'] },
      { status: 'mitigate', targetIds: ['db'] },
      { status: 'accept', targetIds: ['user'] },
      { status: 'eliminate', targetIds: ['user'] },
    ])
    expect(Object.fromEntries(fires)).toEqual({ web: 3, browse: 2, db: 1 })
  })
})
