/** The rows of People and access. */

import type { Account, Invitation, Membership } from '@/features/organization/types/organization'

export type PeopleRow =
  | { kind: 'member'; key: string; account: Account; membership: Membership }
  | { kind: 'unplaced'; key: string; account: Account }
  | { kind: 'invitation'; key: string; invitation: Invitation }

/** One row per membership, then people in no OU, then open invitations. */
export function peopleRows(accounts: Account[], invitations: Invitation[]): PeopleRow[] {
  const members: PeopleRow[] = []
  const unplaced: PeopleRow[] = []
  for (const account of accounts) {
    if (account.memberships.length === 0) {
      unplaced.push({ kind: 'unplaced', key: `account-${account.id}`, account })
    }
    for (const membership of account.memberships) {
      members.push({ kind: 'member', key: `membership-${membership.id}`, account, membership })
    }
  }
  const invited: PeopleRow[] = invitations.map((invitation) => ({
    kind: 'invitation',
    key: `invitation-${invitation.id}`,
    invitation,
  }))
  return [...members, ...unplaced, ...invited]
}
