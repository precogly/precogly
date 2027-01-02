import type { ThreatSuggestion } from '@/features/ai/api/suggest'
import { SEVERITIES, type Severity } from '@/types/severity'
import type { LibraryThreat, Suggestions, TargetRef, Threat } from '../../types/threat'

/** One line of the "From library" list. */
export interface LibraryRow {
  threat: LibraryThreat
  severity: Severity | ''
  /** The component or flow it is suggested for. Null for a search result. */
  target: TargetRef | null
  /** Why the AI picked it. */
  rationale?: string
}

function sameTarget(left: TargetRef, right: TargetRef) {
  return left.type === right.type && left.id === right.id
}

function worstFirst(left: LibraryRow, right: LibraryRow) {
  const rank = (row: LibraryRow) =>
    row.severity ? SEVERITIES.indexOf(row.severity) : SEVERITIES.length
  return rank(left) - rank(right) || left.threat.name.localeCompare(right.threat.name)
}

/** What is suggested for these places, or for the whole model without any. */
export function suggestedRows(suggestions: Suggestions | undefined, targets: TargetRef[]): LibraryRow[] {
  return (suggestions?.targets ?? [])
    .filter((entry) => targets.length === 0 || targets.some((target) => sameTarget(target, entry)))
    .flatMap(({ type, id, threats }) =>
      threats.map(({ threat, severity }) => ({ threat, severity, target: { type, id } }))
    )
    .sort(worstFirst)
}

/** How many nobody has looked at, for the count beside "+ Threat". */
export function countSuggested(suggestions: Suggestions | undefined, targets: TargetRef[]): number {
  return suggestedRows(suggestions, targets).length
}

/** Search results: a threat that is suggested here keeps its place and severity. */
export function searchRows(found: LibraryThreat[], suggested: LibraryRow[]): LibraryRow[] {
  return found.flatMap((threat) => {
    const here = suggested.filter((row) => row.threat.id === threat.id)
    return here.length > 0 ? here : [{ threat, severity: '' as const, target: null }]
  })
}

/** The suggestions in the AI's order, with its reasons. */
export function rankedRows(ranking: ThreatSuggestion[], suggested: LibraryRow[]): LibraryRow[] {
  return ranking.flatMap((entry) => {
    const row = suggested.find(({ threat }) => threat.id === entry.threatLibrary)
    return row ? [{ ...row, rationale: entry.rationale }] : []
  })
}

export function rowKey(row: Pick<LibraryRow, 'threat' | 'target'>): string {
  return row.target ? `${row.threat.id}:${row.target.type}:${row.target.id}` : String(row.threat.id)
}

/** The threats of the model that came from this library threat. */
export function alreadyThere(threat: LibraryThreat, threats: Threat[]): Threat[] {
  return threats.filter((existing) => existing.threatLibrary === threat.id)
}
