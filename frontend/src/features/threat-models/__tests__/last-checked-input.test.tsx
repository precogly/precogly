import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LastCheckedInput } from '../components/workspace/AssumptionsEditor'

describe('LastCheckedInput', () => {
  it('shows the date of the datetime the API returns', () => {
    const markup = renderToStaticMarkup(<LastCheckedInput value="2026-12-01T00:00:00Z" onChange={() => {}} />)
    expect(markup).toContain('value="2026-12-01"')
  })

  it('is empty when there is no date', () => {
    const markup = renderToStaticMarkup(<LastCheckedInput value={null} onChange={() => {}} />)
    expect(markup).toContain('value=""')
  })
})
