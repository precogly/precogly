import { describe, it, expect } from 'vitest'
import {
  NEW_ZONE_TRUST_LEVEL,
  TRUST_LEVEL_ZONE_COLORS,
  getDisplayedTrustLevel,
  getTrustLevel,
  trustLevelZoneColor,
  zoneDisplayColor,
  zoneTypeHasTrustLevel,
} from '../lib/zone-trust-level'
import { ZONE_COLOR_OPTIONS } from '@/types/domain'

describe('zone trust level display rule (plan F13, 11.11)', () => {
  it('a new zone starts at 50', () => {
    expect(NEW_ZONE_TRUST_LEVEL).toBe(50)
  })

  describe('getTrustLevel', () => {
    it('is null when the key is missing: no 75 fallback', () => {
      expect(getTrustLevel({ label: 'DMZ' })).toBeNull()
      expect(getTrustLevel(undefined)).toBeNull()
      expect(getTrustLevel(null)).toBeNull()
    })

    it('is null for a value that is not a number', () => {
      expect(getTrustLevel({ trustLevel: '50' })).toBeNull()
      expect(getTrustLevel({ trustLevel: Number.NaN })).toBeNull()
    })

    it('returns the number, clamped to 0..100', () => {
      expect(getTrustLevel({ trustLevel: 0 })).toBe(0)
      expect(getTrustLevel({ trustLevel: 60 })).toBe(60)
      expect(getTrustLevel({ trustLevel: 140 })).toBe(100)
      expect(getTrustLevel({ trustLevel: -5 })).toBe(0)
    })
  })

  describe('zoneTypeHasTrustLevel', () => {
    it('is true for trust and network zones only', () => {
      expect(zoneTypeHasTrustLevel('trust')).toBe(true)
      expect(zoneTypeHasTrustLevel('network')).toBe(true)
      expect(zoneTypeHasTrustLevel('physical')).toBe(false)
      expect(zoneTypeHasTrustLevel('geographic')).toBe(false)
    })
  })

  describe('getDisplayedTrustLevel', () => {
    it('shows the level of a trust zone (the default type) when set', () => {
      expect(getDisplayedTrustLevel({ trustLevel: 60 })).toBe(60)
      expect(getDisplayedTrustLevel({ zoneType: 'trust', trustLevel: 0 })).toBe(0)
    })

    it('shows the level of a network zone', () => {
      expect(getDisplayedTrustLevel({ zoneType: 'network', trustLevel: 90 })).toBe(90)
    })

    it('shows nothing when the level is not set', () => {
      expect(getDisplayedTrustLevel({ zoneType: 'trust' })).toBeNull()
      expect(getDisplayedTrustLevel({ zoneType: 'network', trustLevel: null })).toBeNull()
    })

    it('shows nothing on a zone type that carries no trust level, even with a stale value', () => {
      expect(getDisplayedTrustLevel({ zoneType: 'physical', trustLevel: 40 })).toBeNull()
    })
  })

  describe('zone colour by trust level (#684)', () => {
    it('uses the four documented bands', () => {
      expect(trustLevelZoneColor(0)).toBe('#ef4444')
      expect(trustLevelZoneColor(25)).toBe('#ef4444')
      expect(trustLevelZoneColor(26)).toBe('#f59e0b')
      expect(trustLevelZoneColor(50)).toBe('#f59e0b')
      expect(trustLevelZoneColor(51)).toBe('#22c55e')
      expect(trustLevelZoneColor(75)).toBe('#22c55e')
      expect(trustLevelZoneColor(76)).toBe('#14b8a6')
      expect(trustLevelZoneColor(100)).toBe('#14b8a6')
    })

    it('only uses colours the zone colour picker offers', () => {
      const offered = ZONE_COLOR_OPTIONS.map((option) => option.borderColor as string)
      for (const band of TRUST_LEVEL_ZONE_COLORS) expect(offered).toContain(band.color)
      for (const level of [0, 30, 60, 90]) expect(offered).toContain(trustLevelZoneColor(level))
    })

    it('tints a zone that has a level and no colour of its own', () => {
      expect(zoneDisplayColor({ zoneType: 'trust', trustLevel: 10 })).toBe('#ef4444')
      expect(zoneDisplayColor({ zoneType: 'network', trustLevel: 90 })).toBe('#14b8a6')
    })

    it('leaves a zone with no level to the default green', () => {
      expect(zoneDisplayColor({ zoneType: 'trust' })).toBeUndefined()
      expect(zoneDisplayColor(undefined)).toBeUndefined()
    })

    it('does not tint a zone type that carries no trust level', () => {
      expect(zoneDisplayColor({ zoneType: 'physical', trustLevel: 10 })).toBeUndefined()
    })

    it('keeps the colour the user picked', () => {
      expect(zoneDisplayColor({ zoneType: 'trust', trustLevel: 90, zoneColor: '#8b5cf6' })).toBe('#8b5cf6')
    })
  })
})
