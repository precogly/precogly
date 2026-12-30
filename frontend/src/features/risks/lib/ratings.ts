/** What the form shows before saving. The server's figures are the ones kept:
 *  backend/apps/threats/severity.py and backend/apps/risks/owasp.py. */

import i18n from '@/i18n'
import { SEVERITIES, type Severity } from '@/types/severity'
import type { LinkableThreat, OwaspGroup } from '../types/risk'

export const likelihoodLabels = () => [
  i18n.t('risks:likelihoodLevels.veryLow'),
  i18n.t('risks:likelihoodLevels.low'),
  i18n.t('risks:likelihoodLevels.medium'),
  i18n.t('risks:likelihoodLevels.high'),
  i18n.t('risks:likelihoodLevels.certain'),
]
export const impactLabels = () => [
  i18n.t('risks:impactLevels.negligible'),
  i18n.t('risks:impactLevels.low'),
  i18n.t('risks:impactLevels.moderate'),
  i18n.t('risks:impactLevels.major'),
  i18n.t('risks:impactLevels.catastrophic'),
]

const HIGHEST_SCORE_OF_BAND: Array<[number, Severity]> = [
  [2, 'negligible'],
  [6, 'low'],
  [12, 'medium'],
  [19, 'high'],
  [25, 'critical'],
]

export function matrixLevel(likelihood: number | null, impact: number | null): Severity | '' {
  if (likelihood === null || impact === null) return ''
  const score = likelihood * impact
  return HIGHEST_SCORE_OF_BAND.find(([highest]) => score <= highest)?.[1] ?? 'critical'
}

/** 1 to 5, and 0 for none. */
export function severityRank(severity: Severity | '' | null | undefined): number {
  return severity ? SEVERITIES.length - SEVERITIES.indexOf(severity) : 0
}

/** The highest-severity linked threat that has a likelihood and an impact. */
export function prefillThreat(threats: LinkableThreat[]): LinkableThreat | undefined {
  return threats
    .filter((threat) => threat.likelihood !== null && threat.impact !== null)
    .sort(
      (first, second) =>
        severityRank(second.severity) - severityRank(first.severity) ||
        second.likelihood! * second.impact! - first.likelihood! * first.impact!
    )[0]
}

export type OwaspBand = 'low' | 'medium' | 'high'
export type OwaspValues = Record<string, number>

const OWASP_MATRIX: Record<OwaspBand, Record<OwaspBand, Severity>> = {
  low: { low: 'negligible', medium: 'low', high: 'medium' },
  medium: { low: 'low', medium: 'medium', high: 'high' },
  high: { low: 'medium', medium: 'high', high: 'critical' },
}

function bandOf(score: number): OwaspBand {
  if (score < 3) return 'low'
  return score < 6 ? 'medium' : 'high'
}

/** One decimal, a half going to the even digit, as Python rounds. */
function roundOneDecimal(value: number): number {
  const tenths = value * 10
  const below = Math.floor(tenths)
  if (tenths - below === 0.5) return (below % 2 === 0 ? below : below + 1) / 10
  return Math.round(tenths) / 10
}

const LIKELIHOOD_GROUPS = ['threat_agent', 'vulnerability']

/** Null until all sixteen factors have a value. */
export function owaspScore(groups: OwaspGroup[], values: OwaspValues) {
  const factors = groups.flatMap((group) =>
    group.factors.map((factor) => ({ group: group.group, value: values[factor.abbreviation] }))
  )
  if (factors.length === 0 || factors.some((factor) => factor.value === undefined)) return null
  const mean = (isLikelihood: boolean) => {
    const chosen = factors.filter(
      (factor) => LIKELIHOOD_GROUPS.includes(factor.group) === isLikelihood
    )
    return roundOneDecimal(chosen.reduce((sum, factor) => sum + factor.value, 0) / chosen.length)
  }
  const likelihood = mean(true)
  const impact = mean(false)
  return {
    likelihood,
    impact,
    likelihoodBand: bandOf(likelihood),
    impactBand: bandOf(impact),
    level: OWASP_MATRIX[bandOf(likelihood)][bandOf(impact)],
  }
}

/** "SL:5/M:9/..." as the server stores it, with the factors chosen so far. */
export function owaspVector(groups: OwaspGroup[], values: OwaspValues): string {
  return groups
    .flatMap((group) => group.factors)
    .filter((factor) => values[factor.abbreviation] !== undefined)
    .map((factor) => `${factor.abbreviation}:${values[factor.abbreviation]}`)
    .join('/')
}

export function owaspValues(vector: string): OwaspValues {
  return Object.fromEntries(
    vector
      .split('/')
      .filter(Boolean)
      .map((part) => {
        const [abbreviation, value] = part.split(':')
        return [abbreviation, Number(value)]
      })
  )
}
