import { format } from 'date-fns'
import type { Person } from '@/features/organization/types/organization'

export function formatDay(value: string | null | undefined): string {
  return value ? format(new Date(value), 'd MMM yyyy') : ''
}

export function personName(person: Person | null | undefined): string {
  return person?.name || person?.email || ''
}

export function requirementLabel(requirement: { code: string; framework?: string }): string {
  return requirement.framework ? `${requirement.framework} ${requirement.code}` : requirement.code
}
