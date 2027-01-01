import i18n from '@/i18n'
import {
  parseThreatSearch,
  threatMatchesSearch,
} from '@/features/dfd-editor/components/threat-analysis/threat-search'
import { SEVERITIES } from '@/types/severity'
import { TRIAGE_STATUSES } from '@/types/triage'
import type { Threat } from '../../types/threat'

export interface ThreatSort {
  by: 'number' | 'place' | 'severity' | 'triage' | 'status'
  descending: boolean
}

export function placesOf(threat: Threat): string {
  if (threat.wholeSystem || threat.targets.length === 0) return i18n.t('threat-models:threatTable.wholeSystem')
  return threat.targets.map(({ name, type }) => name ?? type).join(', ')
}

export function visibleThreats(threats: Threat[], typed: string): Threat[] {
  const search = parseThreatSearch(typed)
  return threats.filter((threat) =>
    threatMatchesSearch(
      {
        number: threat.number,
        name: threat.name,
        targetNames: threat.targets.map(({ name }) => name ?? ''),
      },
      search
    )
  )
}

const STATUS_ORDER = [null, 'mitigated', 'being-addressed', 'exposed']

/** Higher is worse, so descending puts the worst first. */
function rankOf(threat: Threat, by: ThreatSort['by']): number {
  if (by === 'severity') {
    return threat.shownSeverity ? SEVERITIES.length - SEVERITIES.indexOf(threat.shownSeverity) : 0
  }
  if (by === 'triage') {
    return TRIAGE_STATUSES.findIndex(({ value }) => value === threat.triageStatus)
  }
  if (by === 'status') return STATUS_ORDER.indexOf(threat.status)
  return threat.number
}

export function sortThreats(threats: Threat[], { by, descending }: ThreatSort): Threat[] {
  const direction = descending ? -1 : 1
  return [...threats].sort((left, right) => {
    const difference =
      by === 'place'
        ? placesOf(left).localeCompare(placesOf(right))
        : rankOf(left, by) - rankOf(right, by)
    return difference * direction || left.number - right.number
  })
}
