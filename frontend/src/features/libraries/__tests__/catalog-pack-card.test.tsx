import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CatalogPackCard } from '../components/CatalogPackCard'
import type { UnifiedPack } from '../components/unified-pack'
import { makePack } from './pack-fixtures'

function renderCard(
  pack: UnifiedPack,
  { canImport = true, fullVersionPack = null }: { canImport?: boolean; fullVersionPack?: UnifiedPack | null } = {},
): string {
  return renderToStaticMarkup(
    <CatalogPackCard
      pack={pack}
      onImport={() => {}}
      onPreview={() => {}}
      isImporting={false}
      canImport={canImport}
      fullVersionPack={fullVersionPack}
      onShowFullVersion={() => {}}
    />,
  )
}

describe('CatalogPackCard', () => {
  it('marks a pack imported earlier whose files are gone as source not available', () => {
    const markup = renderCard(
      makePack({ relativePath: '', source: undefined, isInDatabase: true, isImported: true, importedVersions: ['1.0.0'] }),
    )
    expect(markup).toContain('data-testid="source-not-available"')
    expect(markup).not.toContain('pack-source-badge')
  })

  it('shows a Demo badge and a Bundled badge on a bundled demo pack', () => {
    const markup = renderCard(
      makePack({ slug: 'demo-aws', relativePath: 'demo-component-libraries/demo-aws', source: 'bundled', isDemo: true }),
    )
    expect(markup).toContain('data-testid="demo-pack-badge"')
    expect(markup).toContain('Bundled')
    expect(markup).not.toContain('Source not available')
  })

  it('shows a Library repo badge on a catalog pack', () => {
    const markup = renderCard(makePack({ slug: 'aws' }))
    expect(markup).toContain('Library repo')
    expect(markup).not.toContain('demo-pack-badge')
  })

  it('shows no Demo badge on the bundled STRIDE, the full pack', () => {
    const markup = renderCard(
      makePack({ slug: 'stride-taxonomy', relativePath: 'taxonomies/stride-taxonomy', source: 'bundled' }),
    )
    expect(markup).not.toContain('demo-pack-badge')
    expect(markup).toContain('Bundled')
  })

  it('marks a newer version, lists the imported ones and offers the import to those who may', () => {
    const newer = makePack({
      isImported: true,
      isNewer: true,
      version: '2026.03.01.1',
      importedVersions: ['2026.02.01.1', '2026.01.01.1'],
    })
    const markup = renderCard(newer)
    expect(markup).toContain('data-testid="newer-version-badge"')
    expect(markup).toContain('Imported: 2026.02.01.1, 2026.01.01.1')
    expect(markup).toContain('Import 2026.03.01.1')

    expect(renderCard(newer, { canImport: false })).not.toContain('import-button')
  })

  it('offers no import of a version that is already imported', () => {
    const markup = renderCard(
      makePack({ isInDatabase: true, isImported: true, importedVersions: ['1.0.0'] }),
    )
    expect(markup).not.toContain('import-button')
    expect(markup).not.toContain('newer-version-badge')
  })

  it('has a Full version link only when the full pack is offered', () => {
    const demo = makePack({
      slug: 'demo-aws',
      source: 'bundled',
      relativePath: 'demo-component-libraries/demo-aws',
      isDemo: true,
    })
    const full = makePack({ slug: 'aws', name: 'AWS' })
    expect(renderCard(demo, { fullVersionPack: full })).toContain('Full version: AWS')
    expect(renderCard(demo)).not.toContain('full-version-link')
  })
})
