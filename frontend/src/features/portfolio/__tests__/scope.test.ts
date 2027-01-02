import { describe, expect, it } from 'vitest'
import { itemRows } from '../lib/item-rows'
import { itemsInScope, usableScope } from '../lib/scope'

const orgUnits = [
  { id: 1, name: 'Acme', parent: null },
  { id: 2, name: 'Engineering', parent: 1 },
  { id: 3, name: 'Web', parent: 2 },
  { id: 4, name: 'Finance', parent: 1 },
]

const items = [
  { id: 10, name: 'Acme', parent: null, owningOrgUnit: 1 },
  { id: 11, name: 'Online services', parent: 10, owningOrgUnit: 2 },
  { id: 12, name: 'Web app', parent: 11, owningOrgUnit: 3 },
  { id: 13, name: 'Reports', parent: 11, owningOrgUnit: 4 },
  { id: 14, name: 'Ledger', parent: 10, owningOrgUnit: 4 },
]

const names = (kept: Array<{ name: string }>) => kept.map((item) => item.name)

describe('itemsInScope', () => {
  it('keeps everything when no OU is chosen', () => {
    expect(itemsInScope(items, orgUnits, { orgUnit: null, includesChildren: true })).toEqual(items)
  })

  it('keeps the items of the OU and everything under them', () => {
    const kept = itemsInScope(items, orgUnits, { orgUnit: 2, includesChildren: false })
    expect(names(kept)).toEqual(['Online services', 'Web app', 'Reports'])
  })

  it('adds the items of sub-OUs when they are included', () => {
    expect(names(itemsInScope(items, orgUnits, { orgUnit: 3, includesChildren: true }))).toEqual([
      'Web app',
    ])
    expect(itemsInScope(items, orgUnits, { orgUnit: 1, includesChildren: true })).toHaveLength(5)
    expect(itemsInScope(items, orgUnits, { orgUnit: 1, includesChildren: false })).toHaveLength(5)
  })

  it('leaves out an OU below unless sub-OUs are included', () => {
    const webOnly = items.filter((item) => item.id !== 11).map((item) => ({ ...item, parent: null }))
    expect(itemsInScope(webOnly, orgUnits, { orgUnit: 2, includesChildren: false })).toEqual([])
    expect(names(itemsInScope(webOnly, orgUnits, { orgUnit: 2, includesChildren: true }))).toEqual([
      'Web app',
    ])
  })
})

describe('usableScope', () => {
  const saved = { orgUnit: 3, includesChildren: false }

  it('keeps a saved OU the person can see', () => {
    expect(usableScope(saved, orgUnits)).toEqual(saved)
  })

  it('shows everything when there is one OU or the saved one is out of sight', () => {
    expect(usableScope(saved, [orgUnits[2]!]).orgUnit).toBeNull()
    expect(usableScope(saved, orgUnits.slice(0, 2)).orgUnit).toBeNull()
  })
})

describe('itemRows', () => {
  it('keeps the parents of a match visible, even when collapsed', () => {
    const rows = itemRows(items, ' web ', new Set([11]))
    expect(rows.map((row) => [row.node.name, row.depth])).toEqual([
      ['Acme', 0],
      ['Online services', 1],
      ['Web app', 2],
    ])
  })

  it('leaves out what is under a collapsed item', () => {
    const rows = itemRows(items, '', new Set([11]))
    expect(names(rows.map((row) => row.node))).toEqual(['Acme', 'Ledger', 'Online services'])
    expect(rows.map((row) => row.hasChildren)).toEqual([true, false, true])
  })
})
