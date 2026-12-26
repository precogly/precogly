import type { Control } from '../../types/control'
import type { CountermeasureMapping, Requirement } from '../../types/requirement'

/**
 * The controls that can still be linked (suggested ones first), those of them the
 * library maps to the requirement, and the mapped countermeasures with no control.
 */
export function suggestions(
  mappings: CountermeasureMapping[],
  controls: Control[],
  requirement: Pick<Requirement, 'controls'>,
  item: { id: number }
) {
  const mapped = new Set(mappings.map((mapping) => mapping.countermeasureKey))
  const linked = new Set(requirement.controls.map((control) => control.id))
  const isSuggested = (control: Control) =>
    control.countermeasureKey !== '' && mapped.has(control.countermeasureKey)
  const available = controls
    .filter(
      (control) =>
        !linked.has(control.id) &&
        !(control.portfolioItem !== item.id && control.optedOutHere) &&
        control.status !== 'rejected' &&
        control.status !== 'decommissioned'
    )
    .sort((first, second) => Number(isSuggested(second)) - Number(isSuggested(first)))
  // Several versions of a pack say the same thing: offer the newest entry.
  const newest = new Map(mappings.map((mapping) => [mapping.countermeasureKey, mapping]))
  const inUse = new Set(controls.map((control) => control.countermeasureKey))
  return {
    available,
    existing: available.filter(isSuggested),
    fromLibrary: [...newest.values()].filter((mapping) => !inUse.has(mapping.countermeasureKey)),
  }
}
