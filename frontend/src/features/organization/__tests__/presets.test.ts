import { describe, expect, it } from 'vitest'
import { PRESET_LEVELS, presetOf } from '../lib/presets'

describe('presets', () => {
  it('fills the three levels as the design says', () => {
    const summary = Object.fromEntries(
      Object.entries(PRESET_LEVELS).map(([name, row]) => [
        name,
        [row.threatModelsLevel, row.riskAssessmentsLevel, row.verificationsLevel],
      ])
    )
    expect(summary).toEqual({
      engineer: ['write', 'invisible', 'write'],
      security: ['approve', 'read', 'approve'],
      grc: ['read', 'approve', 'read'],
      auditor: ['read', 'read', 'read'],
    })
  })

  it('names matching levels and calls anything else custom', () => {
    expect(presetOf(PRESET_LEVELS.grc)).toBe('grc')
    expect(presetOf({ ...PRESET_LEVELS.grc, threatModelsLevel: 'write' })).toBe('custom')
  })
})
