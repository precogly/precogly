import { describe, expect, it } from 'vitest'
import { suggestions } from '../components/requirements/suggestions'
import type { CountermeasureMapping } from '../types/requirement'
import { makeControl } from './control-fixtures'

const mapping = (id: number, countermeasureKey: string) =>
  ({ id, countermeasureLibrary: id, countermeasureName: countermeasureKey, countermeasureKey }) as CountermeasureMapping

const item = { id: 2 }

describe('controls suggested for a requirement', () => {
  it('match across pack versions, and each countermeasure is offered once', () => {
    const fromOldPack = makeControl({ id: 1, countermeasureLibrary: 900, countermeasureKey: 'aws/tls' })
    const other = makeControl({ id: 2, countermeasureKey: '' })
    const result = suggestions(
      [mapping(10, 'aws/tls'), mapping(11, 'aws/waf'), mapping(12, 'aws/waf')],
      [other, fromOldPack],
      { controls: [] },
      item
    )
    expect(result.existing.map((control) => control.id)).toEqual([1])
    expect(result.available.map((control) => control.id)).toEqual([1, 2])
    expect(result.fromLibrary.map((entry) => entry.id)).toEqual([12])
  })

  it('leave out what is linked, stopped or opted out of', () => {
    const controls = [
      makeControl({ id: 1 }),
      makeControl({ id: 2, status: 'rejected' }),
      makeControl({ id: 3, portfolioItem: 1, optedOutHere: true }),
      makeControl({ id: 4 }),
    ]
    const linked = { controls: [{ id: 1 }] } as Parameters<typeof suggestions>[2]
    expect(suggestions([], controls, linked, item).available.map((control) => control.id)).toEqual([4])
  })
})
