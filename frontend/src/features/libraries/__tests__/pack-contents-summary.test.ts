import { describe, expect, it } from 'vitest'

import { packContentsSummary } from '../components/pack-list-helpers'
import { makePack } from './pack-fixtures'

describe('packContentsSummary', () => {
  it('a components pack names every count and what it adds', () => {
    const aws = makePack({ componentCount: 41, threatCount: 171, countermeasureCount: 188, templateCount: 9 })
    expect(packContentsSummary(aws)).toBe(
      '41 components, 171 threats, 188 countermeasures and 9 diagram templates. ' +
        'The components go into the palette, and their threats are suggested when you use them.',
    )
  })

  it('a pack of components says it has no threats', () => {
    const azure = makePack({ packType: 'components', componentCount: 45, templateCount: 4 })
    expect(packContentsSummary(azure)).toBe(
      '45 components and 4 diagram templates. The components go into the palette. This pack has no threats of its own.',
    )
  })

  it('a requirement pack counts sets and requirements', () => {
    expect(packContentsSummary(makePack({ packType: 'requirements', frameworkCount: 1, requirementCount: 28 }))).toBe(
      '1 requirement set with 28 requirements. They apply to the items you set them on.',
    )
    expect(packContentsSummary(makePack({ packType: 'requirements', frameworkCount: 2, requirementCount: 38 }))).toMatch(
      /^2 requirement sets with 38 requirements\./,
    )
  })

  it('a taxonomy counts its entries', () => {
    expect(packContentsSummary(makePack({ packType: 'taxonomy', taxonomyCount: 1, taxonomyEntryCount: 116 }))).toBe(
      '1 taxonomy with 116 entries. They become the categories of threats on the items you set it on.',
    )
    expect(packContentsSummary(makePack({ packType: 'taxonomy', taxonomyCount: 1, taxonomyEntryCount: 1 }))).toMatch(
      /^1 taxonomy with 1 entry\./,
    )
  })

  it('a pack with nothing counted points to Preview', () => {
    expect(packContentsSummary(makePack({ relativePath: '', source: undefined }))).toBe(
      'Use Preview to see what this pack contains.',
    )
  })
})
