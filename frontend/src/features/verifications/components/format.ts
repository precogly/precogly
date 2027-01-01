import type { Person } from '@/features/organization/types/organization'

export function personName(person: Person | null | undefined): string {
  return person?.name || person?.email || ''
}

export function requirementLabel(requirement: { code: string; framework?: string }): string {
  return requirement.framework ? `${requirement.framework} ${requirement.code}` : requirement.code
}
