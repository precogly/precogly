import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatMonth,
  formatNumber,
  formatRelative,
} from '../format'

const NOON = new Date(2026, 10, 15, 14, 30)

/** Intl puts a narrow no-break space before PM. */
const plain = (text: string) => text.replace(/\s/g, ' ')

describe('dates and numbers', () => {
  // The browser is British: that must not show.
  beforeEach(() => vi.stubGlobal('navigator', { language: 'en-GB', languages: ['en-GB'] }))
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('writes dates the American way', () => {
    expect(formatDate(NOON)).toBe('Nov 15, 2026')
    expect(formatDate(NOON.toISOString())).toBe('Nov 15, 2026')
    expect(formatDate(NOON, 'long')).toBe('November 15, 2026')
    expect(plain(formatDateTime(NOON))).toBe('Nov 15, 2026, 2:30 PM')
    expect(formatMonth(NOON)).toBe('Nov')
  })

  it('keeps the day of a date without a time, wherever the browser is', () => {
    const timeZone = process.env.TZ
    try {
      for (const zone of ['America/Los_Angeles', 'UTC', 'Asia/Tokyo']) {
        process.env.TZ = zone
        expect(formatDate('2026-12-01')).toBe('Dec 1, 2026')
      }
    } finally {
      if (timeZone === undefined) delete process.env.TZ
      else process.env.TZ = timeZone
    }
  })

  it('writes nothing for no date', () => {
    expect([formatDate(null), formatDate(undefined), formatDate(''), formatDateTime(null), formatRelative(null)]).toEqual(['', '', '', '', ''])
  })

  it('says how long ago something was', () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 18, 14, 30) })
    expect(formatRelative(NOON)).toBe('3 days ago')
  })

  it('writes numbers and money', () => {
    expect(formatNumber(1234567.5)).toBe('1,234,567.5')
    expect(formatNumber(2161000, { notation: 'compact', maximumFractionDigits: 2 })).toBe('2.16M')
    expect(formatCurrency(1234.5, 'USD')).toBe('$1,234.50')
    expect(formatCurrency(0.0042, 'USD', { maximumFractionDigits: 4 })).toBe('$0.0042')
  })
})
