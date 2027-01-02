import { describe, expect, it } from 'vitest'

import { itemsToApplyTo, thingsToApply } from '../lib/where-to-apply'
import type { ItemFramework, ItemPack, PackToApply } from '../types/packs'

const aws: PackToApply = {
  id: 7,
  slug: 'aws',
  name: 'AWS',
  version: '2026.12.18.1',
  packType: 'components',
  frameworks: [],
}

function requirementPack(...levels: string[]): PackToApply {
  return {
    id: 8,
    slug: 'asvs',
    name: 'OWASP ASVS',
    version: '2026.12.18.1',
    packType: 'requirements',
    frameworks: levels.map((level, index) => ({
      id: 20 + index,
      slug: `asvs-${level}`,
      name: `ASVS ${level}`,
      version: '5.0',
      requirementCount: 10,
    })),
  }
}

describe('where a pack should apply', () => {
  it('sets it on the root item, the picked items, or nowhere', () => {
    expect(itemsToApplyTo('organization', 1, [4, 5])).toEqual([1])
    expect(itemsToApplyTo('some', 1, [4, 5])).toEqual([4, 5])
    expect(itemsToApplyTo('later', 1, [4, 5])).toEqual([])
  })

  it('offers the sets of a requirement pack one by one, and ticks a single one', () => {
    const several = thingsToApply([aws, requirementPack('L1', 'L2')], [], [])
    expect(several.map((thing) => [thing.kind, thing.id, thing.tickedAtTheStart])).toEqual([
      ['pack', 7, true],
      ['framework', 20, false],
      ['framework', 21, false],
    ])
    expect(thingsToApply([requirementPack('L1')], [], [])[0].tickedAtTheStart).toBe(true)
  })

  it('names the items that have another version, and not those with this one', () => {
    const packRows = [
      { slug: 'aws', libraryPack: 3, portfolioItemName: 'Wallet' },
      { slug: 'aws', libraryPack: 7, portfolioItemName: 'Cards' },
    ] as ItemPack[]
    const frameworkRows = [
      { slug: 'asvs-L1', framework: 2, portfolioItemName: 'Shop' },
    ] as ItemFramework[]
    const things = thingsToApply([aws, requirementPack('L1')], packRows, frameworkRows)
    expect(things.map((thing) => thing.otherVersionOn)).toEqual([['Wallet'], ['Shop']])
  })
})
