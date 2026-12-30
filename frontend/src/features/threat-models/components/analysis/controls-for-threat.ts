import i18n from '@/i18n'
import type { Control } from '@/features/verifications/types/control'
import type { LibraryCountermeasure, SuggestedControl } from '../../types/threat'

export interface LinkableControl {
  control: Control
  suggested: boolean
}

/** The item's controls that this threat doesn't have yet, suggested ones first. */
export function linkableControls(
  controls: Control[],
  linkedIds: number[],
  suggestions: SuggestedControl[],
  search: string
): LinkableControl[] {
  const linked = new Set(linkedIds)
  const suggestedIds = new Set(suggestions.map(({ existingControl }) => existingControl?.id))
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return controls
    .filter((control) => {
      const text = `${control.displayNumber} ${control.name} ${control.itemName}`.toLowerCase()
      return !linked.has(control.id) && !isStopped(control.status) && words.every((word) => text.includes(word))
    })
    .map((control) => ({ control, suggested: suggestedIds.has(control.id) }))
    .sort((left, right) => Number(right.suggested) - Number(left.suggested))
}

/** The control the item has, or inherits, for a countermeasure of any version
 *  of its pack. One that still stands goes before one that was stopped. */
export function controlFor(countermeasure: LibraryCountermeasure, controls: Control[]) {
  const same = controls.filter((control) => control.countermeasureKey === countermeasure.key)
  return same.find(({ status }) => !isStopped(status)) ?? same[0] ?? null
}

export function isStopped(status: Control['status']): boolean {
  return status === 'rejected' || status === 'decommissioned'
}

/** "ASVS 13.2.1" */
export function satisfiesText(countermeasure: LibraryCountermeasure): string {
  const [first, ...rest] = countermeasure.satisfies
  if (!first) return ''
  const { framework, sectionCode } = first
  return rest.length > 0
    ? i18n.t('threat-models:controlsForThreat.satisfiesAndMore', {
        framework,
        sectionCode,
        count: rest.length,
      })
    : i18n.t('threat-models:controlsForThreat.satisfies', { framework, sectionCode })
}
