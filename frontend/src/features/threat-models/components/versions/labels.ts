import i18n from '@/i18n'
import type { Person } from '@/features/organization/types/organization'
import type {
  ChangeGroup,
  ModelCheck,
  SignOff,
  ThreatModelVersion,
} from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'

export function personName(person: Person | null | undefined): string {
  return person ? person.name || person.email : i18n.t('common:unknown')
}

const STATE_LABELS: Record<SignOff['state'], string> = {
  get draft() {
    return i18n.t('threat-models:stateLabels.draft')
  },
  get attested() {
    return i18n.t('threat-models:stateLabels.attested')
  },
  get approved() {
    return i18n.t('threat-models:stateLabels.approved')
  },
  get 'in-review'() {
    return i18n.t('threat-models:stateLabels.inReview')
  },
  get 'changes-requested'() {
    return i18n.t('threat-models:stateLabels.changesRequested')
  },
  get replaced() {
    return i18n.t('threat-models:stateLabels.replaced')
  },
}

export function signOffStatus(signOff: SignOff | undefined): string {
  if (!signOff) return ''
  const label = STATE_LABELS[signOff.state]
  if (!signOff.changedSince) return label
  return i18n.t('threat-models:labels.changedSince', { label })
}

/** "approved Oct 30, 2026 by S. Haddad" */
export function signedLine(version: ThreatModelVersion): string {
  const signed = { date: formatDate(version.signedAt), person: personName(version.signedBy) }
  return version.state === 'approved'
    ? i18n.t('threat-models:labels.approvedBy', signed)
    : i18n.t('threat-models:labels.attestedBy', signed)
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
