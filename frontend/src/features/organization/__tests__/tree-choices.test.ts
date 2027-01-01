import { describe, expect, it } from 'vitest'
import {
  firstTypeUnder,
  movedBy,
  nearestTypeId,
  parentChoices,
  typesUnderParent,
  wordsFrom,
} from '../lib/tree-choices'

const types = [
  { id: 1, name: 'Product', canNest: false },
  { id: 2, name: 'System', canNest: true },
]
const nodes = [
  { id: 10, name: 'Root', parent: null, type: null },
  { id: 11, name: 'Wallet', parent: 10, type: 1 },
  { id: 12, name: 'API', parent: 11, type: 2 },
  { id: 13, name: 'Untyped', parent: 12, type: null },
]
const namesOf = (rows: Array<{ node: { name: string } }>) => rows.map((row) => row.node.name)

describe('tree choices', () => {
  it('looks through untyped nodes for the type above', () => {
    expect(nearestTypeId(nodes, 13)).toBe(2)
    expect(nearestTypeId(nodes, 10)).toBeNull()
  })

  it('offers only types allowed under the parent', () => {
    expect(typesUnderParent(types, nodes, 10).map((type) => type.id)).toEqual([1, 2])
    expect(typesUnderParent(types, nodes, 13).map((type) => type.id)).toEqual([2])
  })

  it('starts a new node on the next type down', () => {
    expect(firstTypeUnder(types, nodes, 10)).toBe(1)
    expect(firstTypeUnder(types, nodes, 11)).toBe(2)
    // The last type: under itself if it can nest, else nothing.
    expect(firstTypeUnder(types, nodes, 12)).toBe(2)
    expect(firstTypeUnder([types[0]], nodes, 11)).toBeNull()
  })

  it('never offers a node or what is below it as its parent', () => {
    expect(namesOf(parentChoices(nodes, types, { id: 12, type: 2 }))).toEqual(['Root', 'Wallet'])
  })

  it('leaves out parents the type cannot sit under', () => {
    expect(namesOf(parentChoices(nodes, types, { type: 1 }))).toEqual(['Root'])
  })

  it('moves one entry and stays inside the list', () => {
    expect(movedBy(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
    expect(movedBy(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  })

  it('splits a list of words', () => {
    expect(wordsFrom(' cards, names,, cards ')).toEqual(['cards', 'names'])
  })
})
