import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PACK_LIBRARY_URL, PacksLoadingNotice } from '../components/PacksLoadingNotice'

describe('PacksLoadingNotice', () => {
  it('says where the packs are loading from and links there', () => {
    const markup = renderToStaticMarkup(<PacksLoadingNotice />)
    expect(markup).toContain('Loading library packs from')
    expect(markup).toContain(`href="${PACK_LIBRARY_URL}"`)
    expect(markup).toContain('role="status"')
  })
})
