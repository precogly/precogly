import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'

import type { SourcePackInfo } from '../api/packs'
import { buildUnifiedPacks, packCategoryFromPath, serverErrorMessage } from '../components/pack-list-helpers'
import { makeVersion } from './pack-fixtures'

function sourcePack(overrides: Partial<SourcePackInfo>): SourcePackInfo {
  return {
    slug: 'pack',
    name: 'Pack',
    description: '',
    version: '1.0.0',
    packType: 'full',
    author: '',
    tags: [],
    path: '',
    relativePath: 'threat-libraries/pack',
    isInDatabase: false,
    importedVersions: [],
    isNewer: false,
    componentCount: 0,
    threatCount: 0,
    countermeasureCount: 0,
    taxonomyCount: 0,
    dependsOn: [],
    ...overrides,
  }
}

describe('packCategoryFromPath', () => {
  it.each([
    ['demo-standards/demo-asvs', 'standards'],
    ['demo-threat-libraries/demo-aws', 'threat-libraries'],
    ['taxonomies/stride-taxonomy', 'taxonomies'],
    ['threat-libraries/aws', 'threat-libraries'],
    ['', ''],
  ])('%s is category %s', (relativePath, category) => {
    expect(packCategoryFromPath(relativePath)).toBe(category)
  })
})

describe('buildUnifiedPacks', () => {
  it('previews the offered version from the database only when that version is imported', () => {
    const offered = sourcePack({ slug: 'aws', version: '2.0.0', importedVersions: ['1.0.0'], isNewer: true })
    const [pack] = buildUnifiedPacks([offered], [makeVersion({ id: 7, slug: 'aws', version: '1.0.0' })])
    expect(pack).toMatchObject({ isImported: true, isInDatabase: false, databaseId: null })
  })

  it('keeps uploaded packs and hand-written entries out of the catalog', () => {
    const packs = buildUnifiedPacks(
      [],
      [
        makeVersion({ id: 1, slug: 'own', source: 'uploaded' }),
        makeVersion({ id: 2, slug: 'by-hand', source: 'by-hand' }),
        makeVersion({ id: 3, slug: 'gone', version: '1.0.0' }),
        makeVersion({ id: 4, slug: 'gone', version: '2.0.0' }),
      ],
    )
    expect(packs.map((pack) => [pack.slug, pack.databaseId, pack.importedVersions])).toEqual([
      ['gone', 4, ['2.0.0', '1.0.0']],
    ])
  })

  it("takes isDemo from the server, not from the pack's folder", () => {
    const packs = buildUnifiedPacks(
      [
        sourcePack({ slug: 'demo-aws', relativePath: 'demo-threat-libraries/demo-aws', isDemo: true }),
        sourcePack({ slug: 'stride-taxonomy', relativePath: 'demo-taxonomies/stride-taxonomy', isDemo: false }),
        sourcePack({ slug: 'older-server' }),
      ],
      [],
    )
    expect(packs.map((pack) => [pack.slug, pack.isDemo])).toEqual([
      ['demo-aws', true],
      ['stride-taxonomy', false],
      ['older-server', false],
    ])
  })
})

describe('serverErrorMessage', () => {
  it('returns the error text the server sent', () => {
    const error = new ApiError('API Error: 404 Not Found', 404, {
      error: "Source files for pack 'aws' are not available on this server",
    })
    expect(serverErrorMessage(error)).toBe("Source files for pack 'aws' are not available on this server")
  })

  it('returns null without a usable body', () => {
    expect(serverErrorMessage(new ApiError('API Error: 500', 500))).toBeNull()
    expect(serverErrorMessage(new ApiError('API Error: 400', 400, { error: 42 }))).toBeNull()
    expect(serverErrorMessage(new Error('network'))).toBeNull()
    expect(serverErrorMessage(null)).toBeNull()
  })
})
