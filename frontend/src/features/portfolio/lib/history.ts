import type { LoggedChange } from '@/features/portfolio/api/item-threat-models'

export interface LoggedNote {
  note: LoggedChange
  /** The changes since the note before it, or since the last signed version. */
  changes: number
}

/** The notes logged after `lastChange`, newest first. `log` is newest first. */
export function notesSince(log: LoggedChange[], lastChange: number | null): LoggedNote[] {
  const notes: LoggedNote[] = []
  for (const entry of log) {
    if (lastChange !== null && entry.id <= lastChange) break
    if (entry.kind === 'note') notes.push({ note: entry, changes: 0 })
    else if (notes.length > 0) notes[notes.length - 1].changes += 1
  }
  return notes
}
