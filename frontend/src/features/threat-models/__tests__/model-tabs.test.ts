import { describe, it, expect } from 'vitest'
import { readModelRoute } from '../lib/model-tabs'

describe('threat model URLs', () => {
  it('reads links to a threat, a component and a version', () => {
    expect(readModelRoute('threats', 'T7')).toEqual({
      page: 'threat-analysis',
      view: undefined,
      selection: { threat: 'T7' },
    })
    expect(readModelRoute('components', '318')).toEqual({
      page: 'threat-analysis',
      view: 'components',
      selection: { component: 318 },
    })
    expect(readModelRoute('versions', '3')).toEqual({ page: 'version', version: 3 })
    expect(readModelRoute('versions', 'review')).toEqual({ page: 'version', version: 'review' })
  })

  it('redirects what names no screen', () => {
    expect(readModelRoute(undefined, undefined)).toEqual({ redirect: 'overview' })
    expect(readModelRoute('risk-analysis', undefined)).toEqual({ redirect: 'overview' })
    expect(readModelRoute('versions', 'latest')).toEqual({ redirect: 'overview' })
    expect(readModelRoute('threat-analysis', undefined)).toEqual({
      redirect: 'threat-analysis/components',
    })
  })
})
