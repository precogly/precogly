import type { Owned } from '@/types/verification'

export function ownerLabel(row: Partial<Owned>): string {
  return row.ownerPerson?.name || row.ownerPerson?.email || row.ownerName || ''
}
