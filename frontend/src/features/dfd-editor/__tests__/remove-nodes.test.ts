import { describe, expect, it } from 'vitest'
import { removeNodes } from '../lib/remove-nodes'
import type { DiagramNode } from '../types'

function node(id: string, type: string, x: number, y: number, parentId?: string): DiagramNode {
  return { id, type, position: { x, y }, parentId, data: { label: id } } as DiagramNode
}

const nodes = [
  node('outer', 'trustZone', 700, 400),
  node('inner', 'trustZone', 400, 230, 'outer'),
  node('web', 'process', 40, 60, 'inner'),
  node('worker', 'process', 10, 20, 'web'),
]

function remove(...ids: string[]) {
  return Object.fromEntries(
    removeNodes(nodes, new Set(ids)).map(({ id, parentId, position }) => [id, { parentId, ...position }])
  )
}

describe('removeNodes', () => {
  it('moves the contents of a nested zone to the zone around it', () => {
    const result = remove('inner')
    expect(result.inner).toBeUndefined()
    expect(result.web).toEqual({ parentId: 'outer', x: 440, y: 290 })
    expect(result.worker).toEqual({ parentId: 'web', x: 10, y: 20 })
  })

  it('moves the contents of a top-level zone to the canvas', () => {
    expect(remove('outer').inner).toEqual({ parentId: undefined, x: 1100, y: 630 })
  })

  it('skips every removed ancestor when nested zones go together', () => {
    expect(remove('outer', 'inner').web).toEqual({ parentId: undefined, x: 1140, y: 690 })
  })

  it('moves the contents of a process container', () => {
    expect(remove('web').worker).toEqual({ parentId: 'inner', x: 50, y: 80 })
  })

  it('leaves other nodes untouched', () => {
    expect(removeNodes(nodes, new Set(['worker']))).toEqual(nodes.slice(0, 3))
  })
})
