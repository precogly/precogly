import { describe, expect, it, vi } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import { invalidateThreatReaders } from '../api/threats'
import { riskKeys } from '../api/risks'

describe('invalidateThreatReaders', () => {
  it('invalidates risk queries along with threat and analysis readers', () => {
    const invalidateQueries = vi.fn()
    invalidateThreatReaders({ invalidateQueries } as unknown as QueryClient)
    const keys = invalidateQueries.mock.calls.map(([options]) => options.queryKey)
    expect(keys).toContainEqual(riskKeys.all)
    expect(keys).toContainEqual(['threat-model-threats'])
    expect(keys).toContainEqual(['threat-models'])
  })
})
