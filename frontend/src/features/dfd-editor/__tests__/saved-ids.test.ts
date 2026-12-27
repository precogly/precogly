import { describe, expect, it } from 'vitest'
import { withoutSavedIds } from '../lib/saved-ids'

describe('withoutSavedIds', () => {
  it('removes the database IDs and keeps everything else', () => {
    expect(withoutSavedIds({ label: 'Payment API', technology: 'Django', componentId: 20 })).toEqual({
      label: 'Payment API',
      technology: 'Django',
    })
    expect(withoutSavedIds({ label: 'Internal', trustZoneId: 3 })).toEqual({ label: 'Internal' })
    expect(withoutSavedIds({ label: 'Pay', dataflowId: 5 })).toEqual({ label: 'Pay' })
    expect(withoutSavedIds({ label: 'DMZ', trustBoundaryId: 7 })).toEqual({ label: 'DMZ' })
  })

  it('keeps the inventory system the user picked', () => {
    expect(withoutSavedIds({ label: 'Shop', componentId: 20, orgsystemId: 4 })).toEqual({
      label: 'Shop',
      orgsystemId: 4,
    })
  })

  it('does not change the original', () => {
    const original = { label: 'Payment API', componentId: 20 }
    withoutSavedIds(original)
    expect(original.componentId).toBe(20)
  })
})
