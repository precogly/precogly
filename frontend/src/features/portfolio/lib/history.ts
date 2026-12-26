import type { LoggedChange } from '@/features/portfolio/api/item-threat-models'

/** The notes logged after `lastChange`, newest first. `log` is newest first. */
export function notesSince(log: LoggedChange[], lastChange: number | null): LoggedChange[] {
  return log.filter(
    (entry) => entry.kind === 'note' && (lastChange === null || entry.id > lastChange)
  )
}
