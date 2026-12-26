import { describe, expect, it } from 'vitest'

import type { ImportResult } from '../api/packs'
import { itemsToApplyTo, packToApply } from '../lib/where-to-apply'

const imported = {
  packId: 7,
  packSlug: 'aws',
  packName: 'AWS',
  version: '2026.12.18.1',
  asksWhereToApply: true,
} as ImportResult

describe('where a pack should apply', () => {
  it('is asked only when the server says so', () => {
    expect(packToApply(imported)).toEqual({
      id: 7,
      slug: 'aws',
      name: 'AWS',
      version: '2026.12.18.1',
    })
    expect(packToApply({ ...imported, asksWhereToApply: false })).toBeNull()
  })

  it('sets it on the root item, the picked items, or nowhere', () => {
    expect(itemsToApplyTo('organization', 1, [4, 5])).toEqual([1])
    expect(itemsToApplyTo('some', 1, [4, 5])).toEqual([4, 5])
    expect(itemsToApplyTo('later', 1, [4, 5])).toEqual([])
  })
})
