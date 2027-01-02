import { describe, expect, it } from 'vitest'

import { filterParams, readFilters, visibleControls } from '../components/controls/control-filters'
import { makeControl } from './control-fixtures'

const read = (query: string) => readFilters(new URLSearchParams(query))

const controls = [
  makeControl({ id: 1, number: 1, portfolioItem: 1, itemName: 'Bank', owner: 7, verification: 'verified', evidenceFrom: '2026-10-22T00:00:00Z' }),
  makeControl({ id: 2, number: 2, ownerName: 'Platform team', verification: 'verified', evidenceFrom: '2025-12-16T00:00:00Z' }),
  makeControl({ id: 9, number: 9, owner: 7, verification: 'failing', awaitingReview: 1 }),
]

const shownNumbers = (query: string) =>
  visibleControls(controls, read(query), 7, new Set([1])).map((control) => control.number)

describe('control filters in the address', () => {
  it('keeps a plain list free of parameters and round-trips the others', () => {
    expect(filterParams(read('')).toString()).toBe('')
    const query = 'children=0&verification=failing&owner=me&sort=oldest'
    expect(filterParams(read(query)).toString()).toBe(query)
  })

  it('ignores values it does not know', () => {
    expect(read('verification=great&sort=colour')).toMatchObject({ verification: 'all', sort: 'item' })
  })

  it('finds my failing controls and what awaits review', () => {
    expect(shownNumbers('owner=me&verification=failing')).toEqual([9])
    expect(shownNumbers('verification=awaiting-review')).toEqual([9])
    expect(shownNumbers('owner=platform%20team')).toEqual([2])
  })

  it('lists inherited controls last, or the oldest proof first', () => {
    expect(shownNumbers('')).toEqual([2, 9, 1])
    expect(shownNumbers('sort=oldest')).toEqual([2, 1, 9])
  })

  it('leaves out deleted controls unless asked', () => {
    const gone = makeControl({ id: 4, number: 4, status: 'decommissioned' })
    const numbers = (query: string) =>
      visibleControls([gone], read(query), 7, new Set()).map((control) => control.number)
    expect(numbers('')).toEqual([])
    expect(numbers('deleted=1')).toEqual([4])
  })
})
