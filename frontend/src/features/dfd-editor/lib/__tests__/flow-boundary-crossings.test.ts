import { describe, expect, it } from 'vitest'
import type { Edge } from '@xyflow/react'
import { getCrossedBoundaries } from '../flow-boundary-crossings'

// P holds C, C holds G; S is P's sibling. The process "proc" sits in G and
// holds "inner", so a component's zone is found through a non-zone parent.
const nodes = new Map([
  ['P', { type: 'trustZone' }],
  ['C', { type: 'trustZone', parentId: 'P' }],
  ['G', { type: 'trustZone', parentId: 'C' }],
  ['S', { type: 'trustZone' }],
  ['inP', { type: 'process', parentId: 'P' }],
  ['inC', { type: 'process', parentId: 'C' }],
  ['proc', { type: 'process', parentId: 'G' }],
  ['inner', { type: 'process', parentId: 'proc' }],
  ['inS', { type: 'datastore', parentId: 'S' }],
  ['outside', { type: 'humanActor' }],
])

const boundary = (id: string, source: string, target: string): Edge =>
  ({ id, source, target, type: 'trustBoundary' })
const flow = (source: string, target: string): Edge =>
  ({ id: 'f', source, target, type: 'dataFlow' })

const crossed = (from: string, to: string, boundaries: Edge[]) =>
  getCrossedBoundaries(flow(from, to), boundaries, nodes).map(({ id }) => id)

describe('getCrossedBoundaries', () => {
  it('follows the zones, not the drawing', () => {
    const boundaries = [boundary('PS', 'P', 'S'), boundary('GP', 'G', 'P'), boundary('CP', 'C', 'P')]
    expect(crossed('inC', 'inS', boundaries)).toEqual(['PS'])
    expect(crossed('inner', 'inP', boundaries)).toEqual(['GP', 'CP'])
  })

  it('does not cross when both ends stay on one side', () => {
    expect(crossed('inner', 'inC', [boundary('PC', 'P', 'C')])).toEqual([])
    expect(crossed('inC', 'inS', [boundary('CG', 'C', 'G')])).toEqual([])
  })

  it('ignores ends outside every zone', () => {
    expect(crossed('inC', 'outside', [boundary('PS', 'P', 'S')])).toEqual([])
  })

  it('works in either direction', () => {
    expect(crossed('inS', 'inC', [boundary('PS', 'S', 'P')])).toEqual(['PS'])
  })
})
