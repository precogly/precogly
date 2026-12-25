import { describe, it, expect } from 'vitest'
import type { DiagramNode } from '../types'
import { alignNodes, distributeNodes, getArrangeableNodes } from '../lib/arrange'

function box(id: string, x: number, y: number, width: number, height: number, extra: Partial<DiagramNode> = {}) {
  return {
    id,
    type: 'process',
    position: { x, y },
    style: { width, height },
    selected: true,
    data: { label: id },
    ...extra,
  } as DiagramNode
}

const positions = (nodes: DiagramNode[]) => Object.fromEntries(nodes.map(({ id, position }) => [id, position]))

describe('arrange', () => {
  const nodes = [box('a', 0, 0, 100, 100), box('b', 300, 50, 50, 20), box('c', 120, 200, 80, 40)]

  it.each([
    ['left', { a: [0, 0], b: [0, 50], c: [0, 200] }],
    ['center', { a: [125, 0], b: [150, 50], c: [135, 200] }],
    ['right', { a: [250, 0], b: [300, 50], c: [270, 200] }],
    ['top', { a: [0, 0], b: [300, 0], c: [120, 0] }],
    ['middle', { a: [0, 70], b: [300, 110], c: [120, 100] }],
    ['bottom', { a: [0, 140], b: [300, 220], c: [120, 200] }],
  ] as const)('aligns to the %s', (alignment, expected) => {
    expect(positions(alignNodes(nodes, alignment))).toEqual(
      Object.fromEntries(Object.entries(expected).map(([id, [x, y]]) => [id, { x, y }]))
    )
  })

  it('makes the gaps equal and keeps the outer nodes in place', () => {
    // 350 wide, minus 230 of boxes, leaves two gaps of 60.
    expect(positions(distributeNodes(nodes, 'horizontal'))).toEqual({
      a: { x: 0, y: 0 },
      b: { x: 300, y: 50 },
      c: { x: 160, y: 200 },
    })
  })

  it('aligns nodes in different zones by their place on the canvas', () => {
    const zoned = [
      box('zone', 500, 500, 300, 300, { type: 'trustZone', selected: false }),
      box('inside', 40, 40, 100, 100, { parentId: 'zone' }),
      box('outside', 0, 900, 100, 100),
    ]
    expect(positions(alignNodes(zoned, 'left'))).toEqual({
      zone: { x: 500, y: 500 },
      inside: { x: -500, y: 40 },
      outside: { x: 0, y: 900 },
    })
  })

  it('moves a selected zone with its contents, not each of them apart', () => {
    const zone = box('zone', 500, 500, 300, 300, { type: 'trustZone' })
    const inside = box('inside', 40, 40, 100, 100, { parentId: 'zone' })
    expect(getArrangeableNodes([zone, inside])).toEqual([zone])
  })

  it('survives nodes that are each other\'s parent, as a damaged file can have', () => {
    const child = box('child', 0, 0, 10, 10, { parentId: 'a' })
    const cycle = [
      box('a', 0, 0, 100, 100, { parentId: 'b', selected: false }),
      box('b', 0, 0, 100, 100, { parentId: 'a', selected: false }),
      child,
    ]
    expect(getArrangeableNodes(cycle)).toEqual([child])
  })

  it('does nothing without enough selected nodes', () => {
    const one = [nodes[0], { ...nodes[1], selected: false }]
    expect(alignNodes(one, 'left')).toBe(one)
    expect(distributeNodes(nodes.slice(0, 2), 'vertical')).toHaveLength(2)
  })
})
