import { describe, expect, it } from 'vitest'

import { removalLines } from '../lib/removal-lines'

const preview = {
  name: 'PCI DSS',
  itemName: 'Web app',
  itemsBelow: 3,
  stillAppliesFrom: '',
  requirements: 64,
  requirementsWithWork: 12,
  refusal: '',
}

describe('the question before a removal', () => {
  it('says what stops, what has work on it, and that nothing is deleted', () => {
    const lines = removalLines('requirements', preview)
    expect(lines[0]).toBe('PCI DSS stops applying to Web app and 3 items below.')
    expect(lines[1]).toBe('12 requirements are Failing or have evidence or an opt-out.')
    expect(lines.at(-1)).toBe('Nothing is deleted.')
  })

  it('leaves out the work when there is none', () => {
    const lines = removalLines('taxonomy', { ...preview, itemsBelow: 0, requirementsWithWork: 0 })
    expect(lines[0]).toBe('PCI DSS stops applying to Web app.')
    expect(lines.join(' ')).not.toContain('Failing')
  })

  it('says when an item above still brings it', () => {
    expect(removalLines('components', { ...preview, stillAppliesFrom: 'Payments' })).toEqual([
      'PCI DSS is also set on Payments, so it still applies to Web app.',
    ])
  })
})
