import i18n from '@/i18n'
import { CONTROL_STATUS_LABELS, type ControlStatus } from '@/types/verification'
import { CHANGE_LABELS, type ChangeKind } from '../types/control'
import type { ActivityEntry } from '../types/activity'

function changeWords(change: unknown, item: string | null): string {
  const words =
    change === 'opt-out'
      ? i18n.t('verifications:activityWords.optOut')
      : (CHANGE_LABELS[change as ChangeKind]?.toLowerCase() ??
        i18n.t('verifications:activityWords.change'))
  return item ? i18n.t('verifications:activityWords.changeOn', { change: words, item }) : words
}

/** Longer values, such as the text of evidence, are only named. */
const LONGEST_SHOWN = 40

function valueWords(value: unknown): string | null {
  if (value === null || value === '') return i18n.t('verifications:activityWords.notSet')
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'string' || value.length > LONGEST_SHOWN) return null
  return value.replace(/-/g, ' ')
}

/** "status from identified to treated, rationale" */
function fieldWords(details: Record<string, unknown>): string {
  return Object.entries(details)
    .map(([name, change]) => {
      const field = name
        .replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
        .replace(/_/g, ' ')
      const { from, to } = (change ?? {}) as { from?: unknown; to?: unknown }
      if (from === undefined || to === undefined) return field
      const [before, after] = [valueWords(from), valueWords(to)]
      return before === null || after === null ? field : i18n.t('verifications:activityWords.fieldChanged', { field, before, after })
    })
    .join(', ')
}

/** What happened, and what the person wrote about it. */
export function activityWords(entry: ActivityEntry): { action: string; note: string } {
  const { kind, text, details } = entry
  const item = typeof details.item === 'string' ? details.item : null
  switch (kind) {
    case 'created':
      return {
        action: item
          ? i18n.t('verifications:activityWords.createdOn', { item })
          : i18n.t('verifications:activityWords.created'),
        note: '',
      }
    case 'edited':
      // Responses to a risk come as text: "Response added: Mitigate".
      return Object.keys(details).length > 0
        ? {
            action: i18n.t('verifications:activityWords.changed', { fields: fieldWords(details) }),
            note: '',
          }
        : { action: i18n.t('verifications:activityWords.madeAChange'), note: text }
    case 'status-changed': {
      const status = details.status as { to?: ControlStatus } | undefined
      return {
        action: status?.to
          ? i18n.t('verifications:activityWords.setTo', {
              status: CONTROL_STATUS_LABELS[status.to],
            })
          : i18n.t('verifications:activityWords.setToAnotherStatus'),
        note: text,
      }
    }
    case 'linked':
      return { action: i18n.t('verifications:activityWords.addedTo', { text }), note: '' }
    case 'unlinked':
      return { action: i18n.t('verifications:activityWords.removedFrom', { text }), note: '' }
    case 'evidence':
      return {
        action: text
          ? i18n.t('verifications:activityWords.evidenceTakenBack')
          : i18n.t('verifications:activityWords.evidenceAdded'),
        note: '',
      }
    case 'reviewed':
      if (details.outcome === 'fail') {
        return { action: i18n.t('verifications:activityWords.failureRecorded'), note: text }
      }
      if (details.outcome === 'pass') {
        return { action: i18n.t('verifications:activityWords.evidenceAccepted'), note: text }
      }
      return { action: i18n.t('verifications:activityWords.testReviewed'), note: text }
    case 'requested':
      return {
        action: i18n.t('verifications:activityWords.askedForApproval', {
          change: changeWords(details.change, item),
        }),
        note: text,
      }
    case 'decided': {
      if (typeof details.approved !== 'boolean') {
        return { action: i18n.t('verifications:activityWords.requestTakenBack'), note: '' }
      }
      const change = changeWords(details.change, item)
      return {
        action: details.approved
          ? i18n.t('verifications:activityWords.approved', { change })
          : i18n.t('verifications:activityWords.didNotApprove', { change }),
        note: text,
      }
    }
    case 'closed':
      return { action: i18n.t('verifications:activityWords.closed'), note: text }
    case 'reopened':
      if (details.change !== 'opt-out') {
        return { action: i18n.t('verifications:activityWords.reopened'), note: text }
      }
      return {
        action: item
          ? i18n.t('verifications:activityWords.optedBackInOn', { item })
          : i18n.t('verifications:activityWords.optedBackIn'),
        note: text,
      }
    case 'comment':
      return { action: i18n.t('verifications:activityWords.commented'), note: text }
    default:
      return { action: kind, note: text }
  }
}
