import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { formatReviewDate } from '../../threat-models/components/workspace/review-utils'
import { formatReportDate } from '../utils/labels'

describe('a chosen date, read west of UTC', () => {
  beforeAll(() => {
    vi.stubEnv('TZ', 'America/New_York')
  })
  afterAll(() => {
    vi.unstubAllEnvs()
  })

  it.each(['2026-12-01', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00+00:00'])(
    'keeps its day in reports and reviews (%s)',
    (value) => {
      expect(formatReportDate(value)).toBe('1 Dec 2026')
      expect(formatReviewDate(value)).toMatch(/\b1\b/)
    }
  )

  it('still shows a moment in the reader’s own day', () => {
    expect(formatReportDate('2026-12-01T03:30:00Z')).toBe('30 Nov 2026')
  })
})
