import { describe, expect, it } from 'vitest'
import {
  matrixLevel,
  owaspScore,
  owaspValues,
  owaspVector,
  prefillThreat,
} from '../lib/ratings'
import type { LinkableThreat, OwaspGroup } from '../types/risk'

/** The groups and abbreviations of backend/apps/risks/owasp.py. */
const GROUPS = (
  [
    ['threat_agent', ['SL', 'M', 'O', 'S']],
    ['vulnerability', ['ED', 'EE', 'A', 'ID']],
    ['technical_impact', ['LC', 'LI', 'LAV', 'LAC']],
    ['business_impact', ['FD', 'RD', 'NC', 'PV']],
  ] as const
).map(([group, abbreviations]) => ({
  group,
  label: group,
  factors: abbreviations.map((abbreviation) => ({
    name: abbreviation,
    abbreviation,
    label: abbreviation,
    options: [],
  })),
})) satisfies OwaspGroup[]

const VECTOR = 'SL:5/M:9/O:7/S:9/ED:7/EE:5/A:6/ID:3/LC:7/LI:5/LAV:1/LAC:7/FD:3/RD:5/NC:5/PV:7'

describe('matrix preview', () => {
  it('uses the bands of the server', () => {
    expect(matrixLevel(1, 2)).toBe('negligible')
    expect(matrixLevel(2, 3)).toBe('low')
    expect(matrixLevel(3, 4)).toBe('medium')
    expect(matrixLevel(4, 4)).toBe('high')
    expect(matrixLevel(4, 5)).toBe('critical')
    expect(matrixLevel(4, null)).toBe('')
  })
})

describe('OWASP preview', () => {
  it('scores a vector as the server does', () => {
    expect(owaspScore(GROUPS, owaspValues(VECTOR))).toEqual({
      likelihood: 6.4,
      impact: 5,
      likelihoodBand: 'high',
      impactBand: 'medium',
      level: 'high',
    })
    expect(owaspVector(GROUPS, owaspValues(VECTOR))).toBe(VECTOR)
  })

  it('rounds a half to the even digit, as Python does', () => {
    // Likelihood factors add up to 18: a mean of 2.25.
    const values = owaspValues('SL:3/M:3/O:2/S:2/ED:2/EE:2/A:2/ID:2')
    for (const short of ['LC', 'LI', 'LAV', 'LAC', 'FD', 'RD', 'NC', 'PV']) values[short] = 9
    expect(owaspScore(GROUPS, values)).toMatchObject({ likelihood: 2.2, level: 'medium' })
  })

  it('gives no level until all sixteen factors are chosen', () => {
    expect(owaspScore(GROUPS, { SL: 5 })).toBeNull()
  })
})

describe('starting the inherent rating from the linked threats', () => {
  const threat = (values: Partial<LinkableThreat>) =>
    ({ severity: 'low', likelihood: null, impact: null, ...values }) as LinkableThreat

  it('takes the highest severity that has both likelihood and impact', () => {
    const chosen = prefillThreat([
      threat({ id: 1, severity: 'critical' }),
      threat({ id: 2, severity: 'medium', likelihood: 3, impact: 3 }),
      threat({ id: 3, severity: 'high', likelihood: 4, impact: 4 }),
    ])
    expect(chosen?.id).toBe(3)
    expect(prefillThreat([threat({ severity: 'critical' })])).toBeUndefined()
  })
})
