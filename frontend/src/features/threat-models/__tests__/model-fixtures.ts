import { QueryClient } from '@tanstack/react-query'
import type { ModelOverview, ThreatModel } from '../types/core'

export const overview: ModelOverview = {
  threatCounts: { total: 3, exposed: 1, beingAddressed: 1, mitigated: 0, setAside: 1, setAsideHigh: 0 },
  completionStatus: { systemDefinition: [], coverage: [], qualitySignals: [] },
  needsAttention: [],
}

export function threatModel(changes: Partial<ThreatModel> = {}): ThreatModel {
  return {
    id: '7',
    name: 'Checkout flow',
    description: '',
    portfolioItem: 3,
    portfolioItemName: 'Card authorization',
    isMain: true,
    myLevel: 'write',
    signOff: {
      state: 'draft',
      changedSince: false,
      changesSince: 0,
      lastVersion: null,
      waitingVersion: null,
      lastReview: null,
    },
    blueprints: [],
    dfds: [],
    ...changes,
  }
}

/** A cache that already holds what the page asks for, so nothing is fetched. */
export function clientFor(model: ThreatModel): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(['threat-models', '7'], model)
  client.setQueryData(['threat-models', '7', 'overview'], overview)
  client.setQueryData(['threat-models', '7', 'versions'], [])
  return client
}
