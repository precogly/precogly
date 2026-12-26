import { describe, expect, it } from 'vitest'
import { activityWords } from '../components/activity-words'
import type { ActivityEntry } from '../types/activity'

const edited = (details: Record<string, unknown>, text = '') =>
  activityWords({ kind: 'edited', details, text } as ActivityEntry)

describe('edits in Activity', () => {
  it('gives the old and the new value', () => {
    expect(edited({ targetLevel: { from: '', to: 'low' } }).action).toBe(
      'changed target level from not set to low'
    )
    expect(edited({ inherentImpact: { from: 3, to: 5 } }).action).toBe(
      'changed inherent impact from 3 to 5'
    )
  })

  it('only names a long text', () => {
    expect(edited({ text: { from: 'x'.repeat(41), to: 'short' } }).action).toBe('changed text')
  })

  it('shows what happened to a response', () => {
    expect(edited({}, 'Response added: Mitigate')).toEqual({
      action: 'made a change',
      note: 'Response added: Mitigate',
    })
  })
})
