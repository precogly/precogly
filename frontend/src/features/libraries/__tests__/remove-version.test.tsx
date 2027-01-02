import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { RemovalSummary } from '../components/RemoveVersionDialog'
import type { RemovalCheck } from '../types/packs'
import { makeVersion } from './pack-fixtures'

const check: RemovalCheck = {
  pack: { id: 1, slug: 'aws', name: 'AWS', version: '2026.01.01.1' },
  toDelete: { ...makeVersion({}).contentSummary, threats: 3 },
  usedBy: [],
  dryRun: true,
}

describe('removing a version', () => {
  it('is refused while it is used, saying where', () => {
    const markup = renderToStaticMarkup(
      <RemovalSummary check={{ ...check, usedBy: ['2 portfolio items', '1 control'] }} />,
    )
    expect(markup).toContain('be removed. In use by:')
    expect(markup).toContain('2 portfolio items')
    expect(markup).toContain('1 control')
    expect(markup).not.toContain('This deletes')
  })

  it('says what goes when nothing uses it', () => {
    expect(renderToStaticMarkup(<RemovalSummary check={check} />)).toContain('This deletes its 3 threats.')
  })
})
