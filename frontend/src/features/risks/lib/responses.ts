import type { ResponseStrategy } from '../types/risk'

/** Accepting is a decision, so it is written down. */
export function missingReason(strategy: ResponseStrategy, description: string): boolean {
  return strategy === 'accept' && !description.trim()
}
