import { CONTROL_STATUS_LABELS, type ControlStatus } from '@/types/verification'
import { CHANGE_LABELS, type ChangeKind } from '../types/control'
import type { ActivityEntry } from '../types/activity'

function changeWords(change: unknown): string {
  if (change === 'opt-out') return 'opt-out'
  return CHANGE_LABELS[change as ChangeKind]?.toLowerCase() ?? 'change'
}

function fieldWords(details: Record<string, unknown>): string {
  return Object.keys(details)
    .map((name) => name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`).replace(/_/g, ' '))
    .join(', ')
}

/** What happened, and what the person wrote about it. */
export function activityWords(entry: ActivityEntry): { action: string; note: string } {
  const { kind, text, details } = entry
  const item = typeof details.item === 'string' ? ` on ${details.item}` : ''
  switch (kind) {
    case 'created':
      return { action: `created${item}`, note: '' }
    case 'edited':
      return { action: `edited ${fieldWords(details)}`, note: '' }
    case 'status-changed': {
      const status = details.status as { to?: ControlStatus } | undefined
      return {
        action: `set to ${status?.to ? CONTROL_STATUS_LABELS[status.to] : 'another status'}`,
        note: text,
      }
    }
    case 'linked':
      return { action: `added to ${text}`, note: '' }
    case 'unlinked':
      return { action: `removed from ${text}`, note: '' }
    case 'evidence':
      return { action: text ? 'evidence taken back' : 'evidence added', note: '' }
    case 'reviewed':
      if (details.outcome === 'fail') return { action: 'failure recorded', note: text }
      if (details.outcome === 'pass') return { action: 'evidence accepted', note: text }
      return { action: 'test reviewed', note: text }
    case 'requested':
      return { action: `asked for approval: ${changeWords(details.change)}${item}`, note: text }
    case 'decided':
      if (typeof details.approved !== 'boolean') return { action: 'request taken back', note: '' }
      return {
        action: `${details.approved ? 'approved' : 'did not approve'}: ${changeWords(details.change)}${item}`,
        note: text,
      }
    case 'closed':
      return { action: 'closed', note: text }
    case 'reopened':
      return { action: details.change === 'opt-out' ? `opted back in${item}` : 'reopened', note: text }
    case 'comment':
      return { action: 'commented', note: text }
    default:
      return { action: kind, note: text }
  }
}
