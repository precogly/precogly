import type {
  AccessArea,
  AccessLevel,
  AccessLevels,
  AccessPreset,
} from '@/features/organization/types/organization'

export type NamedPreset = Exclude<AccessPreset, 'custom'>

/** The same four the server has: backend/apps/organizations/presets.py */
export const PRESET_LEVELS: Record<NamedPreset, AccessLevels> = {
  engineer: levels('write', 'invisible', 'write'),
  security: levels('approve', 'read', 'approve'),
  grc: levels('read', 'approve', 'read'),
  auditor: levels('read', 'read', 'read'),
}

export const PRESET_LABELS: Record<AccessPreset, string> = {
  engineer: 'Engineer',
  security: 'Security',
  grc: 'GRC',
  auditor: 'Auditor',
  custom: 'custom',
}

export const LEVEL_LABELS: Record<AccessLevel, string> = {
  invisible: 'Invisible',
  read: 'Read',
  write: 'Write',
  approve: 'Approve',
}

export const AREAS: Array<{ area: AccessArea; field: keyof AccessLevels; label: string }> = [
  { area: 'threat_models', field: 'threatModelsLevel', label: 'Threat Models' },
  { area: 'risk_assessments', field: 'riskAssessmentsLevel', label: 'Risk Assessments' },
  { area: 'verifications', field: 'verificationsLevel', label: 'Verifications' },
]

function levels(
  threatModelsLevel: AccessLevel,
  riskAssessmentsLevel: AccessLevel,
  verificationsLevel: AccessLevel
): AccessLevels {
  return { threatModelsLevel, riskAssessmentsLevel, verificationsLevel }
}

/** Only the three levels of a membership or invitation. */
export function levelsOf(row: AccessLevels): AccessLevels {
  return levels(row.threatModelsLevel, row.riskAssessmentsLevel, row.verificationsLevel)
}

export function sameLevels(first: AccessLevels, second: AccessLevels): boolean {
  return AREAS.every(({ field }) => first[field] === second[field])
}

/** The preset whose three levels match, or "custom". */
export function presetOf(row: AccessLevels): AccessPreset {
  const names = Object.keys(PRESET_LEVELS) as NamedPreset[]
  return names.find((name) => sameLevels(PRESET_LEVELS[name], row)) ?? 'custom'
}

const LEVEL_ORDER: AccessLevel[] = ['invisible', 'read', 'write', 'approve']
const rank = (level: AccessLevel) => LEVEL_ORDER.indexOf(level)

/**
 * The highest level someone may pick in each area: what they may give, or what
 * the other person has already. The server checks the same.
 */
export function highestAllowed(limit: AccessLevels, saved?: AccessLevels): AccessLevels {
  const higher = (field: keyof AccessLevels) =>
    saved && rank(saved[field]) > rank(limit[field]) ? saved[field] : limit[field]
  return levels(
    higher('threatModelsLevel'),
    higher('riskAssessmentsLevel'),
    higher('verificationsLevel')
  )
}

export function isWithin(wanted: AccessLevels, limit: AccessLevels): boolean {
  return AREAS.every(({ field }) => rank(wanted[field]) <= rank(limit[field]))
}

/** The same levels, each brought down to the limit. */
export function broughtDown(wanted: AccessLevels, limit: AccessLevels): AccessLevels {
  const lower = (field: keyof AccessLevels) =>
    rank(wanted[field]) > rank(limit[field]) ? limit[field] : wanted[field]
  return levels(
    lower('threatModelsLevel'),
    lower('riskAssessmentsLevel'),
    lower('verificationsLevel')
  )
}

export function levelsUpTo(level: AccessLevel): AccessLevel[] {
  return LEVEL_ORDER.slice(0, rank(level) + 1)
}

export const NO_LEVELS: AccessLevels = levels('invisible', 'invisible', 'invisible')
export const EVERY_LEVEL: AccessLevels = levels('approve', 'approve', 'approve')
