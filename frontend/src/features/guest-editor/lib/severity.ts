/** Severity from likelihood and impact, as backend/apps/threats/severity.py. */

import { SEVERITIES, type Severity } from '@/types/severity'
import type { GuestRatingLevel } from '../types'

const LIKELIHOOD_SCORES: Record<string, number> = {
  'very-low': 1,
  low: 2,
  medium: 3,
  high: 4,
  'very-high': 4,
  certain: 5,
}
const IMPACT_SCORES: Record<string, number> = {
  negligible: 1,
  low: 2,
  moderate: 3,
  major: 4,
  catastrophic: 5,
}
const BANDS: [number, Severity][] = [
  [2, 'negligible'],
  [6, 'low'],
  [12, 'medium'],
  [19, 'high'],
  [25, 'critical'],
]

/** Empty unless both are set. With several impacts the worst one counts. */
export function computedSeverity(likelihoodLevel: unknown, impactLevels: readonly unknown[]): GuestRatingLevel {
  const likelihood = LIKELIHOOD_SCORES[String(likelihoodLevel)]
  const impact = Math.max(0, ...impactLevels.map((level) => IMPACT_SCORES[String(level)] ?? 0))
  if (!likelihood || !impact) return ''
  return BANDS.find(([highest]) => likelihood * impact <= highest)![1]
}

/** A stored severity; v0.5 called the lowest one "info". */
export function toSeverity(value: unknown): GuestRatingLevel {
  if (value === 'info') return 'negligible'
  return (SEVERITIES as readonly unknown[]).includes(value) ? (value as Severity) : ''
}
