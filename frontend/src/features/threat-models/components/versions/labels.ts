import type { Person } from '@/features/organization/types/organization'
import type {
  ChangeGroup,
  ModelCheck,
  SignOff,
  ThreatModelVersion,
} from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'

export function personName(person: Person | null | undefined): string {
  return person ? person.name || person.email : 'Unknown'
}

const STATE_LABELS: Record<SignOff['state'], string> = {
  draft: 'Draft',
  attested: 'Attested',
  approved: 'Approved',
  'in-review': 'In review',
  'changes-requested': 'Changes requested',
  replaced: 'Draft',
}

export function signOffStatus(signOff: SignOff | undefined): string {
  if (!signOff) return ''
  const label = STATE_LABELS[signOff.state]
  if (!signOff.changedSince) return label
  return `${label}, changed since`
}

/** "approved Oct 30, 2026 by S. Haddad" */
export function signedLine(version: ThreatModelVersion): string {
  const how = version.state === 'approved' ? 'approved' : 'attested'
  return `${how} ${formatDate(version.signedAt)} by ${personName(version.signedBy)}`
}

/** The same comparison read the other way round. */
export function reverseChanges(groups: ChangeGroup[]): ChangeGroup[] {
  return groups.map((group) => ({
    group: group.group,
    added: group.removed,
    removed: group.added,
    changed: group.changed.map((object) => ({
      ...object,
      fields: object.fields?.map(({ field, before, after }) => ({
        field,
        before: after,
        after: before,
      })),
    })),
  }))
}

/** A set-aside threat without a reason stops a version. */
export function isBlocked(checks: ModelCheck[]): boolean {
  return checks.some((check) => check.effect === 'blocks')
}
