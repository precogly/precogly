/** The record of changes in words that follow the name of who made them. */

import { AREAS, LEVEL_LABELS, PRESET_LABELS, presetOf } from '@/features/organization/lib/presets'
import {
  SECOND_APPROVER_OPTIONS,
  SIGNOFF_OPTIONS,
  type SettingOption,
} from '@/features/organization/lib/organization-settings'
import {
  counted,
  itemDeleteLines,
  type ItemDeletePreview,
} from '@/features/organization/lib/what-goes'
import type {
  AccessChange,
  AccessLevel,
  AccessLevels,
} from '@/features/organization/types/organization'

type Values = Record<string, unknown>

/** The record keeps levels as the numbers the server uses. */
const LEVELS: AccessLevel[] = ['invisible', 'read', 'write', 'approve']

export function accessChangeWords(change: AccessChange): string {
  const before = change.before ?? {}
  const after = change.after ?? {}
  const person = change.person?.name || change.person?.email || 'someone'
  const orgUnit = change.orgUnitName ?? 'a deleted OU'
  const item = change.portfolioItemName ?? 'a deleted item'

  switch (change.kind) {
    case 'membership':
      if ('isActive' in after) return `${after.isActive ? 'reactivated' : 'deactivated'} ${person}`
      if (!change.after) return `removed ${person} from ${orgUnit}`
      if (!change.before) return `added ${person} to ${orgUnit} as ${memberWords(after)}`
      return `changed ${person} in ${orgUnit} from ${memberWords(before)} to ${memberWords(after)}`
    case 'person-access':
      if (!change.after) return `stopped sharing ${item} with ${person}`
      if (!change.before) return `shared ${item} with ${person} as ${levelWords(after)}`
      return `changed the access of ${person} to ${item} from ${levelWords(before)} to ${levelWords(after)}`
    case 'admin':
      return after.isAdmin ? `made ${person} an Admin` : `removed ${person} as Admin`
    case 'password-reset-link':
      return `created a password reset link for ${person}`
    case 'org-unit-access':
      if ('owningOrgUnit' in after) {
        return `changed the owning OU of ${item} from ${before.owningOrgUnit} to ${after.owningOrgUnit}`
      }
      return change.after
        ? `gave ${orgUnit} access to ${item}`
        : `removed the access of ${orgUnit} to ${item}`
    case 'organization-setting':
      return settingWords(before, after)
    case 'portfolio-item':
      if (!change.before) return `created the portfolio item ${after.name}`
      if (!change.after) return `deleted the portfolio item ${before.name}${withContents(before)}`
      return `renamed the portfolio item ${before.name} to ${after.name}`
    case 'item-libraries':
      if (!change.before) return `set ${after.name} on ${item}`
      if (!change.after) return `removed ${before.name} from ${item}`
      return `changed ${before.name} on ${item} to ${after.name}`
    case 'org-unit':
      return `deleted the OU ${before.name}${withMembersAndItems(before)}`
    case 'threat-model':
      return `deleted the threat model ${before.name} of ${item}${withSigned(before)}`
    case 'control':
      return `deleted the control ${before.name} of ${item}`
    case 'risk':
      return `deleted the risk ${before.name} of ${item}`
    default:
      return 'made a change'
  }
}

/** "Engineer", or the three levels when they match no preset. */
function levelWords(values: Values): string {
  const levels = Object.fromEntries(
    AREAS.map(({ field }) => [field, LEVELS[Number(values[field])] ?? 'invisible'])
  ) as unknown as AccessLevels
  const preset = presetOf(levels)
  if (preset !== 'custom') return PRESET_LABELS[preset]
  return `custom (${AREAS.map(({ field, label }) => `${label}: ${LEVEL_LABELS[levels[field]]}`).join(', ')})`
}

function memberWords(values: Values): string {
  return `${levelWords(values)}${values.isOrgUnitAdmin ? ' and OU admin' : ''}`
}

function withContents(before: Values): string {
  const lines = itemDeleteLines(before as Partial<ItemDeletePreview>)
  return lines.length > 0 ? `, and with it ${lines.join('; ')}` : ''
}

function withSigned(before: Values): string {
  const signed = Number(before.signedVersions ?? 0)
  return signed > 0 ? `, with ${counted(signed, 'signed version')}` : ''
}

function withMembersAndItems(before: Values): string {
  const names = (value: unknown) => (Array.isArray(value) ? value.join(', ') : '')
  const parts: string[] = []
  if (names(before.orgUnits)) parts.push(`with ${names(before.orgUnits)} below it`)
  if (names(before.members)) parts.push(`removed ${names(before.members)} from it`)
  if (names(before.items)) parts.push(`moved ${names(before.items)} to ${before.movedTo}`)
  return parts.length > 0 ? `, ${parts.join(', ')}` : ''
}

const optionLabel = (options: SettingOption<string>[], value: unknown) =>
  options.find((option) => option.value === value)?.label ?? String(value)

function settingWords(before: Values, after: Values): string {
  const parts: string[] = []
  if ('name' in after) parts.push(`renamed the organization from ${before.name} to ${after.name}`)
  if ('threatModelSignoff' in after) {
    parts.push(
      `set Threat model sign-off to "${optionLabel(SIGNOFF_OPTIONS, after.threatModelSignoff)}"`
    )
  }
  if ('secondApprover' in after) {
    parts.push(
      `set Second approver to "${optionLabel(SECOND_APPROVER_OPTIONS, after.secondApprover)}"`
    )
  }
  if ('riskAssessmentsEnabled' in after) {
    parts.push(`turned risk assessments ${after.riskAssessmentsEnabled ? 'on' : 'off'}`)
  }
  if ('email' in after) {
    parts.push(after.email ? `set the mail server to ${after.email}` : 'removed the mail server')
  }
  return parts.join(' and ') || 'changed a setting'
}
