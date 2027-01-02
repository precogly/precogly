import { describe, expect, it } from 'vitest'

import { groupByPack, newestPackIds } from '../lib/versions'
import { requirementChanges } from '../lib/version-changes'
import type { PackPreviewResponse } from '../api/packs'
import { makeVersion } from './pack-fixtures'

describe('pack versions', () => {
  const packs = [
    makeVersion({ id: 1, slug: 'aws', name: 'AWS', version: '2026.11.26.2' }),
    makeVersion({ id: 2, slug: 'pci', name: 'PCI DSS', version: '2026.01.01.1' }),
    makeVersion({ id: 3, slug: 'aws', name: 'AWS threats', version: '2026.11.26.10' }),
  ]

  it('groups them by pack, newest first, comparing the counter as a number', () => {
    expect(
      groupByPack(packs).map((group) => [group.name, group.versions.map((pack) => pack.id)])
    ).toEqual([
      ['AWS threats', [3, 1]],
      ['PCI DSS', [2]],
    ])
    expect(newestPackIds(packs)).toEqual(new Set([3, 2]))
  })
})

describe('requirements between two versions', () => {
  const previewOf = (...requirements: Array<[string, string]>) =>
    ({
      requirements: requirements.map(([sectionCode, description]) => ({
        sectionCode,
        name: 'Rule',
        description,
        frameworkName: 'ASVS',
      })),
    }) as PackPreviewResponse

  it('lists those with new text, new ones and dropped ones, and not the unchanged', () => {
    const before = previewOf(['V2.1.1', '12 characters'], ['V2.2.1', 'same'], ['V9', 'old'])
    const after = previewOf(['V2.1.1', '15 characters'], ['V2.2.1', 'same'], ['V3', 'new'])

    expect(requirementChanges(before, after, { before: 'ASVS', after: 'ASVS' })).toEqual({
      added: ['V3 Rule'],
      changed: ['V2.1.1 Rule'],
      removed: ['V9 Rule'],
    })
  })
})
