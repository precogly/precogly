import { describe, expect, it } from 'vitest'
import { shapeKey } from '../components/terrain-view/castle/shape-key'
import { buildTerrainLayout } from '../components/terrain-view/terrain-layout'
import type { DiagramEdge, DiagramNode } from '../types'

const node = (id: string, label: string, x: number, type = 'process') =>
  ({ id, type, position: { x, y: 0 }, data: { label }, style: { width: 120, height: 60 } }) as unknown as DiagramNode
const edge = (encrypted: boolean) =>
  ({ id: 'e', source: 'a', target: 'b', type: 'dataFlow', data: { label: 'Send', encrypted } }) as unknown as DiagramEdge

const key = (nodes: DiagramNode[], edges: DiagramEdge[], threats: Parameters<typeof buildTerrainLayout>[2] = new Map()) =>
  shapeKey(buildTerrainLayout(nodes, edges, threats))

describe('shapeKey', () => {
  const base = key([node('a', 'A', 0), node('b', 'B', 300)], [edge(true)])

  it('stays the same when only names or threats change', () => {
    const threats = new Map([['a', { count: 3, maxLevel: 'high' as const }]])
    expect(key([node('a', 'Renamed', 0), node('b', 'B', 300)], [edge(true)], threats)).toBe(base)
  })

  it('changes when an element moves, disappears or changes type, or a flow changes encryption', () => {
    expect(key([node('a', 'A', 60), node('b', 'B', 300)], [edge(true)])).not.toBe(base)
    expect(key([node('a', 'A', 0)], [])).not.toBe(base)
    expect(key([node('a', 'A', 0, 'datastore'), node('b', 'B', 300)], [edge(true)])).not.toBe(base)
    expect(key([node('a', 'A', 0), node('b', 'B', 300)], [edge(false)])).not.toBe(base)
  })
})
