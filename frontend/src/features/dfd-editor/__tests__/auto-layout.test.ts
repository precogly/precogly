import { describe, it, expect } from 'vitest'
import type { DiagramEdge, DiagramNode } from '../types'
import {
  AUTO_LAYOUTS,
  applyLayoutToEdges,
  applyLayoutToNodes,
  buildLayoutSource,
  computeLayout,
  flowSides,
  getSize,
  nearestSide,
} from '../lib/auto-layout'
import { isReverseFlow } from '../lib/flow-bend'
import { facingSides, separate } from '../lib/organic-layout'

function node(id: string, type: string, parentId?: string, extra: Partial<DiagramNode> = {}): DiagramNode {
  return {
    id,
    type,
    parentId,
    position: { x: 0, y: 0 },
    style: { width: 100, height: 80 },
    data: { label: id },
    ...extra,
  } as DiagramNode
}

function flow(id: string, source: string, target: string, label = ''): DiagramEdge {
  return { id, source, target, type: 'dataFlow', data: { label } } as DiagramEdge
}

// Everything starts at 0,0, so any layout has to pull the elements apart.
const nodes: DiagramNode[] = [
  node('scope', 'systemScope'),
  node('app-zone', 'trustZone', 'scope'),
  node('data-zone', 'trustZone', 'scope'),
  node('empty-zone', 'trustZone', 'scope'),
  node('web', 'process', 'app-zone'),
  node('api', 'process', 'app-zone'),
  node('db', 'datastore', 'data-zone'),
  node('user', 'humanActor'),
  node('note', 'stickyNote'),
]
const edges: DiagramEdge[] = [
  flow('f1', 'user', 'web', 'Browse "shop" ${x} | {y}\nsecond line'),
  flow('f2', 'web', 'api', 'A'.repeat(100)),
  flow('f3', 'api', 'db'),
  flow('f4', 'db', 'api'),
  flow('to-zone', 'user', 'data-zone'),
  flow('to-own-zone', 'web', 'app-zone'),
  flow('self', 'api', 'api'),
  flow('dangling', 'api', 'missing'),
  { id: 'b1', source: 'app-zone', target: 'data-zone', type: 'trustBoundary', data: {} } as DiagramEdge,
]

function absoluteBox(all: DiagramNode[], id: string) {
  const found = all.find((candidate) => candidate.id === id)!
  let { x, y } = found.position
  for (let parentId = found.parentId; parentId; ) {
    const parent = all.find((candidate) => candidate.id === parentId)!
    x += parent.position.x
    y += parent.position.y
    parentId = parent.parentId
  }
  return { x, y, right: x + Number(found.style?.width), bottom: y + Number(found.style?.height) }
}

describe('getSize', () => {
  it('uses the default for a size that is not a usable number', () => {
    const size = (width: unknown) => getSize(node('n', 'process', undefined, { style: { width, height: 80 } as never })).width
    expect(size(120.4)).toBe(120)
    for (const width of [undefined, 'zz', NaN, Infinity, -5, 0, {}]) expect(size(width)).toBe(150)
  })
})

describe('auto layout', () => {
  it('uses a different key for each layout', () => {
    expect(new Set(AUTO_LAYOUTS.map((layout) => layout.digit)).size).toBe(AUTO_LAYOUTS.length)
  })

  it('leaves boundaries and dangling flows out of the source', () => {
    const { flows } = buildLayoutSource(nodes, edges)
    expect(flows.map((edge) => edge.id)).toEqual(['f1', 'f2', 'f3', 'f4', 'to-zone', 'to-own-zone', 'self'])
  })

  it('never puts user text in the source', () => {
    const { source } = buildLayoutSource(nodes, edges)
    expect(source).not.toMatch(/shop|\$|\|/)
  })

  it('finds the side a route touches', () => {
    const box = { x: 100, y: 100, width: 100, height: 50 }
    expect(nearestSide({ x: 100, y: 120 }, box)).toBe('left')
    expect(nearestSide({ x: 200, y: 120 }, box)).toBe('right')
    expect(nearestSide({ x: 150, y: 100 }, box)).toBe('top')
    expect(nearestSide({ x: 150, y: 150 }, box)).toBe('bottom')
  })

  it('faces two boxes toward each other', () => {
    const from = { x: 0, y: 0, width: 100, height: 100 }
    expect(facingSides(from, { ...from, x: 300, y: 50 })).toEqual({ source: 'right', target: 'left' })
    expect(facingSides(from, { ...from, x: 50, y: -300 })).toEqual({ source: 'top', target: 'bottom' })
  })

  it('turns a flow around when its route loops around its own box', () => {
    const left = { x: 0, y: 0, width: 100, height: 100 }
    const right = { ...left, x: 300 }
    const below = { ...left, y: 300 }
    // Forward: the sides of the route are kept.
    expect(flowSides([{ x: 50, y: 100 }, { x: 300, y: 50 }], left, right)).toEqual({ source: 'bottom', target: 'left' })
    // Backward: out of the far side of `right` and into the far side of `left`.
    expect(flowSides([{ x: 400, y: 50 }, { x: 0, y: 50 }], right, left)).toEqual({ source: 'left', target: 'right' })
    expect(flowSides([{ x: 50, y: 400 }, { x: 50, y: 0 }], below, left)).toEqual({ source: 'top', target: 'bottom' })
    // One end that faces away is enough.
    expect(flowSides([{ x: 350, y: 100 }, { x: 0, y: 50 }], right, left)).toEqual({ source: 'left', target: 'right' })
  })

  it('pushes a pile of boxes apart', () => {
    const pile = Array.from({ length: 12 }, (_, i) => ({ x: i, y: 2 * i, width: 100 + 10 * i, height: 80 }))
    const moves = separate(pile)
    const moved = pile.map((box, i) => ({ ...box, x: box.x + moves[i].dx, y: box.y + moves[i].dy }))
    expect(separate(moved).every(({ dx, dy }) => dx === 0 && dy === 0)).toBe(true)
  })

  describe.each(AUTO_LAYOUTS)('$name', ({ id }) => {
    it('separates siblings and keeps children inside their parent', async () => {
      const result = applyLayoutToNodes(nodes, await computeLayout(id, nodes, edges))

      for (const child of result) {
        const box = absoluteBox(result, child.id)
        if (child.parentId) {
          const parent = absoluteBox(result, child.parentId)
          expect(box.x).toBeGreaterThanOrEqual(parent.x)
          expect(box.y).toBeGreaterThanOrEqual(parent.y)
          expect(box.right).toBeLessThanOrEqual(parent.right)
          expect(box.bottom).toBeLessThanOrEqual(parent.bottom)
        }
        for (const sibling of result) {
          if (sibling.id === child.id || sibling.parentId !== child.parentId) continue
          const other = absoluteBox(result, sibling.id)
          const isApart =
            box.right <= other.x || other.right <= box.x || box.bottom <= other.y || other.bottom <= box.y
          expect(isApart, `${child.id} overlaps ${sibling.id}`).toBe(true)
        }
      }
      expect(result.find((node) => node.id === 'web')!.style).toEqual({ width: 100, height: 80 })
    })

    it('gives flows named handles, except where they end on a zone', async () => {
      const result = applyLayoutToEdges(edges, nodes, await computeLayout(id, nodes, edges))
      const byId = new Map(result.map((edge) => [edge.id, edge]))
      expect(byId.get('f1')!.sourceHandle).toMatch(/^(left|right|top|bottom)-source$/)
      expect(byId.get('f1')!.targetHandle).toMatch(/^(left|right|top|bottom)-target$/)
      expect(byId.get('to-zone')!.targetHandle).toBeUndefined()
      // A request and its reply share one line.
      expect(isReverseFlow(byId.get('f3')!, byId.get('f4')!)).toBe(true)
      expect(byId.get('b1')).toEqual(edges.find(({ id }) => id === 'b1'))
      expect(byId.get('dangling')).toEqual(edges.find(({ id }) => id === 'dangling'))
    })
  })

  it('resizes a container the user had resized by hand', () => {
    const resized = [node('zone', 'trustZone', undefined, { width: 900, height: 900 }), node('a', 'process', 'zone')]
    const [zone] = applyLayoutToNodes(resized, {
      boxes: new Map([
        ['zone', { x: 10, y: 20, width: 200, height: 160 }],
        ['a', { x: 60, y: 70, width: 100, height: 80 }],
      ]),
      sides: new Map(),
    })
    expect(zone).toMatchObject({ width: 200, height: 160, style: { width: 200, height: 160 } })
  })
})
