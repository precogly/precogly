/**
 * Pure helpers for the risk tab (plan 11.4): board grouping by lifecycle
 * status, the threat picker label, exposure and status display, and the
 * error text a toast shows for a rejected write.
 */

import { ApiError } from '@/lib/api'
import type { AnalysisThreat } from '@/features/dfd-editor/types/threat-analysis'
import { isActiveThreat } from '@/types/triage'
import { ratingInputsFromRating } from '@/features/threat-models/components/rating'
import {
  MATRIX_IMPACT_FROM_LEVEL,
  MATRIX_LIKELIHOOD_FROM_LEVEL,
  RATING_LEVEL_RANK,
  RISK_STATUSES,
  type Risk,
  type RatingInputs,
  type RiskExposure,
  type RiskStatus,
} from '@/types/risk'

/** The six board columns, in lifecycle order. */
export const RISK_BOARD_COLUMNS: { status: RiskStatus; label: string; className: string }[] = [
  { status: 'identified', label: 'Identified', className: 'border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-950' },
  { status: 'assessed', label: 'Assessed', className: 'border-blue-300 bg-blue-50 dark:border-blue-700 dark:bg-blue-950' },
  { status: 'mitigated', label: 'Mitigated', className: 'border-green-300 bg-green-50 dark:border-green-700 dark:bg-green-950' },
  { status: 'accepted', label: 'Accepted', className: 'border-purple-300 bg-purple-50 dark:border-purple-700 dark:bg-purple-950' },
  { status: 'transferred', label: 'Transferred', className: 'border-yellow-300 bg-yellow-50 dark:border-yellow-700 dark:bg-yellow-950' },
  { status: 'retired', label: 'Retired', className: 'border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-950' },
]

export const RISK_STATUS_CLASSES: Record<RiskStatus, string> = {
  identified: 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-950 dark:text-gray-300 dark:border-gray-800',
  assessed: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800',
  mitigated: 'bg-green-100 text-green-800 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800',
  accepted: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950 dark:text-purple-300 dark:border-purple-800',
  transferred: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-950 dark:text-yellow-300 dark:border-yellow-800',
  retired: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-950 dark:text-slate-300 dark:border-slate-800',
}

export const RISK_STATUS_LABELS: Record<RiskStatus, string> = Object.fromEntries(
  RISK_STATUSES.map((entry) => [entry.value, entry.label])
) as Record<RiskStatus, string>

/** Exposure is derived from the linked threats (services.derive_risk_status). */
export const RISK_EXPOSURE_LABELS: Record<RiskExposure, string> = {
  exposed: 'Exposed',
  addressable: 'Addressable',
  mitigated: 'Mitigated',
}

export const RISK_EXPOSURE_CLASSES: Record<RiskExposure, string> = {
  exposed: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800',
  addressable: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800',
  mitigated: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800',
}

/** The backend's methodology guard text (threat_models/serializers.py validate_scoring_method_change). */
export const METHODOLOGY_GUARD_MESSAGE =
  'Delete or re-rate existing risks before changing the methodology.'

/**
 * Group one page of risks into the six board columns. Every status gets an
 * entry (possibly empty) so a column can render even when nothing is in it;
 * a risk with an unknown status is dropped rather than shown twice.
 */
export function groupRisksByStatus<RiskLike extends Pick<Risk, 'status'>>(
  risks: RiskLike[]
): Record<RiskStatus, RiskLike[]> {
  const grouped = Object.fromEntries(
    RISK_BOARD_COLUMNS.map((column) => [column.status, [] as RiskLike[]])
  ) as Record<RiskStatus, RiskLike[]>
  for (const risk of risks) {
    const column = grouped[risk.status]
    if (column) column.push(risk)
  }
  return grouped
}

/** What a threat row in the picker and the linked list needs. */
export interface ThreatPickerEntry {
  threatId: number
  displayNumber: string
  threatName: string | null | undefined
  wholeSystem: boolean
  targets: { name: string | null | undefined }[]
}

/** The picker rows from the analysis payload: active threats with a backend id. */
export function threatPickerEntries(analysisThreats: AnalysisThreat[]): ThreatPickerEntry[] {
  return analysisThreats
    .filter((threat) => isActiveThreat(threat.triageStatus) && threat.backendThreatId)
    .map((threat) => ({
      threatId: threat.backendThreatId,
      displayNumber: threat.displayNumber,
      threatName: threat.threatName,
      wholeSystem: threat.wholeSystem,
      targets: threat.targets,
    }))
}

/**
 * `T7 Name (target, target)`; a whole-system threat says so in the brackets,
 * and a threat with no name falls back to its number alone.
 */
export function threatPickerLabel(entry: ThreatPickerEntry): string {
  const name = entry.threatName?.trim() || `Threat ${entry.displayNumber}`
  const targetNames = entry.targets
    .map((target) => target.name?.trim())
    .filter((targetName): targetName is string => Boolean(targetName))
  const scope = entry.wholeSystem
    ? 'whole system'
    : targetNames.length > 0
      ? targetNames.join(', ')
      : ''
  return scope ? `${entry.displayNumber} ${name} (${scope})` : `${entry.displayNumber} ${name}`
}

/**
 * Whether a picker entry matches a free-text filter: the number (`T7`),
 * the name or any target name, case-insensitively.
 */
export function threatPickerMatches(entry: ThreatPickerEntry, filter: string): boolean {
  const needle = filter.trim().toLowerCase()
  if (!needle) return true
  return threatPickerLabel(entry).toLowerCase().includes(needle)
}

/**
 * The message a toast shows for a failed write. DRF answers validation
 * errors as `{field: [messages]}` or `{detail: message}`; anything else
 * falls back to the given default.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError) || !error.data || typeof error.data !== 'object') return fallback
  const data = error.data as Record<string, unknown>
  const messages = Object.entries(data).flatMap(([field, value]) => {
    const texts = Array.isArray(value) ? value.map(String) : [String(value)]
    return field === 'detail' || field === 'nonFieldErrors' ? texts : texts.map((text) => `${field}: ${text}`)
  })
  return messages.length > 0 ? messages.join(' ') : fallback
}

/**
 * The `YYYY-MM-DD` value for a date input. The API stores a datetime, which a
 * date input shows as empty.
 */
export function targetDateInputValue(targetDate: string | null | undefined): string {
  return targetDate?.slice(0, 10) ?? ''
}

/** A target date or datetime for display, or a dash when there is none. */
export function formatTargetDate(targetDate: string | null | undefined): string {
  if (!targetDate) return '-'
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(targetDate)
  if (!match) return targetDate
  const [, year, month, day] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day))
  if (Number.isNaN(date.getTime())) return targetDate
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

/**
 * The rating inputs a new risk starts with when threats are linked (#31, 2.10):
 * the likelihood and impact of the highest-level linked threat whose rating is
 * a qualitative matrix rating. Null when the risk's method is not the matrix
 * (other engines have no pre-fill), no linked threat has such a rating, or
 * nothing is linked. Ties keep the threat linked first.
 */
export function ratingInputsFromLinkedThreats(
  linkedThreatIds: readonly number[],
  analysisThreats: readonly AnalysisThreat[],
  ratingMethod: string
): RatingInputs | null {
  if (ratingMethod !== 'qualitative-matrix') return null
  let best: { inputs: RatingInputs; rank: number } | null = null
  for (const threatId of linkedThreatIds) {
    const threat = analysisThreats.find((candidate) => candidate.backendThreatId === threatId)
    const rating = threat?.rating
    if (!rating || rating.methodology !== 'qualitative-matrix') continue
    // ratingInputsFromRating falls back to empty inputs when a level has no matrix step.
    if (
      !MATRIX_LIKELIHOOD_FROM_LEVEL[rating.likelihood?.level ?? ''] ||
      !MATRIX_IMPACT_FROM_LEVEL[rating.impact?.level ?? '']
    ) {
      continue
    }
    const inputs = ratingInputsFromRating(rating, ratingMethod)
    const rank = RATING_LEVEL_RANK[rating.level]
    if (best === null || rank > best.rank) best = { inputs: { ...inputs, rationale: '' }, rank }
  }
  return best?.inputs ?? null
}
