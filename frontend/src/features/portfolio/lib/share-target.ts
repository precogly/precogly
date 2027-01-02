import type { ItemSharing } from '@/features/portfolio/types/portfolio'

export interface OrgUnitChoice {
  id: number
  label: string
}

export type ShareTarget =
  | { kind: 'person'; email: string }
  | { kind: 'org-unit'; id: number; label: string }

/** Two OUs can have the same name in different places, so those name their parent too. */
export function orgUnitChoices(units: ItemSharing['orgUnitsToAdd']): OrgUnitChoice[] {
  return units.map(({ id, name, parentName }) => {
    const isShared = units.some((other) => other.id !== id && other.name === name)
    return { id, label: isShared && parentName ? `${name} (${parentName})` : name }
  })
}

/** What was typed: the name of an OU, or an email address. */
export function readShareTarget(text: string, orgUnits: OrgUnitChoice[]): ShareTarget | null {
  const typed = text.trim()
  const unit = orgUnits.find(({ label }) => label.toLowerCase() === typed.toLowerCase())
  if (unit) return { kind: 'org-unit', ...unit }
  return /^[^\s@]+@[^\s@]+$/.test(typed) ? { kind: 'person', email: typed } : null
}
