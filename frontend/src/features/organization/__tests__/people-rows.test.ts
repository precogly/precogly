import { describe, expect, it } from 'vitest'
import { peopleRows } from '../lib/people-rows'
import { safeRedirect } from '../lib/redirect'
import type { Account, Invitation, Membership } from '../types/organization'

const account = (id: number, memberships: Membership[]): Account => ({
  id,
  name: `Person ${id}`,
  email: `person${id}@example.com`,
  isActive: true,
  isAdmin: false,
  hasSignedIn: true,
  memberships,
})

describe('peopleRows', () => {
  it('has a row per membership, then people without an OU, then invitations', () => {
    const memberships = [{ id: 5 }, { id: 6 }] as Membership[]
    const rows = peopleRows([account(1, []), account(2, memberships)], [{ id: 7 } as Invitation])
    expect(rows.map((row) => row.key)).toEqual([
      'membership-5',
      'membership-6',
      'account-1',
      'invitation-7',
    ])
  })
})

describe('safeRedirect', () => {
  it('keeps paths inside the app and drops the rest', () => {
    expect(safeRedirect('/invite/abc')).toBe('/invite/abc')
    expect(safeRedirect('https://example.com')).toBe('/')
    expect(safeRedirect('//example.com')).toBe('/')
    expect(safeRedirect('/\\example.com')).toBe('/')
    expect(safeRedirect(null)).toBe('/')
  })
})
