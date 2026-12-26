import { CONTROL_STATUS_LABELS, type ControlStatus } from '@/types/verification'
import { CHANGE_LABELS, type ChangeKind } from '../types/control'
import type { ActivityEntry } from '../types/activity'

function changeWords(change: unknown): string {
  if (change === 'opt-out') return 'opt-out'
  return CHANGE_LABELS[change as ChangeKind]?.toLowerCase() ?? 'change'
}

/** Longer values, such as the text of evidence, are only named. */
const LONGEST_SHOWN = 40

function valueWords(value: unknown): string | null {
  if (value === null || value === '') return 'not set'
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
      return before === null || after === null ? field : `${field} from ${before} to ${after}`
    })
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
      // Responses to a risk come as text: "Response added: Mitigate".
      return Object.keys(details).length > 0
        ? { action: `changed ${fieldWords(details)}`, note: '' }
        : { action: 'made a change', note: text }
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
