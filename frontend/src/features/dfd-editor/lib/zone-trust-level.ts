/**
 * The zone trust level display rule (plan 11.2, F13).
 *
 * A trust level is meaningful on trust and network zones only (plan 11.11).
 * A missing value means "not set": the backend stores null and nothing is
 * shown. The old fallback of 75 is gone.
 */

import { ZONE_TYPES_WITH_TRUST_LEVEL, type ZoneType } from '@/types/domain'
import { getZoneType } from './canvas-defaults'

/** The level a new zone starts at (plan F13). */
export const NEW_ZONE_TRUST_LEVEL = 50

/** Whether the zone type carries a trust level at all. */
export function zoneTypeHasTrustLevel(zoneType: ZoneType): boolean {
  return ZONE_TYPES_WITH_TRUST_LEVEL.includes(zoneType)
}

/** The stored level as a number in 0..100, or null when not set or not a number. */
export function getTrustLevel(data: Record<string, unknown> | null | undefined): number | null {
  const value = data?.trustLevel
  if (typeof value !== 'number' || Number.isNaN(value)) return null
  return Math.max(0, Math.min(100, Math.round(value)))
}

/**
 * The level the canvas and the panel show, or null when nothing should be
 * shown: the level is not set, or the zone type does not carry one.
 */
export function getDisplayedTrustLevel(data: Record<string, unknown> | null | undefined): number | null {
  if (!zoneTypeHasTrustLevel(getZoneType(data))) return null
  return getTrustLevel(data)
}

/**
 * The trust bands the documentation uses, and the zone colour each one draws
 * in (`docs/concepts/zones-and-boundaries.md`). The colours are the ones the
 * zone colour picker offers, so a tinted zone is an ordinary zone the user can
 * recolour.
 */
export const TRUST_LEVEL_ZONE_COLORS: { upTo: number; color: string }[] = [
  { upTo: 25, color: '#ef4444' },
  { upTo: 50, color: '#f59e0b' },
  { upTo: 75, color: '#22c55e' },
  { upTo: 100, color: '#14b8a6' },
]

/** The colour for a level in 0..100: untrusted red, semi-trusted amber, trusted green, highly trusted teal. */
export function trustLevelZoneColor(level: number): string {
  const band = TRUST_LEVEL_ZONE_COLORS.find((entry) => level <= entry.upTo)
  return (band ?? TRUST_LEVEL_ZONE_COLORS[TRUST_LEVEL_ZONE_COLORS.length - 1]).color
}

/**
 * The colour a zone is drawn in. A stored colour is the user's choice and
 * wins; without one, a zone that shows a trust level is tinted by that level,
 * so an imported zone says how trusted it is without opening the panel
 * (issue #684). Nothing is stored, so the zone still follows a level change.
 */
export function zoneDisplayColor(data: Record<string, unknown> | null | undefined): string | undefined {
  const stored = data?.zoneColor
  if (typeof stored === 'string' && stored) return stored
  const level = getDisplayedTrustLevel(data)
  return level === null ? undefined : trustLevelZoneColor(level)
}
