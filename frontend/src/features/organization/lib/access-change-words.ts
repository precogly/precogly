/** The record of changes in words that follow the name of who made them. */

import i18n from '@/i18n'
import { AREAS, LEVEL_LABELS, PRESET_LABELS, presetOf } from '@/features/organization/lib/presets'
import {
  SECOND_APPROVER_OPTIONS,
  SIGNOFF_OPTIONS,
  type SettingOption,
} from '@/features/organization/lib/organization-settings'
import {
  itemDeleteLines,
  type ItemDeletePreview,
  withSignedVersions,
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
  const person =
    change.person?.name || change.person?.email || i18n.t('organization:accessChange.someone')
  const orgUnit = change.orgUnitName ?? i18n.t('organization:accessChange.deletedOrgUnit')
  const item = change.portfolioItemName ?? i18n.t('organization:accessChange.deletedItem')

  switch (change.kind) {
    case 'membership':
      if ('isActive' in after) {
        return after.isActive
          ? i18n.t('organization:accessChange.reactivated', { person })
          : i18n.t('organization:accessChange.deactivated', { person })
      }
      if (!change.after) {
        return i18n.t('organization:accessChange.memberRemoved', { person, orgUnit })
      }
      if (!change.before) {
        return i18n.t('organization:accessChange.memberAdded', {
          person,
          orgUnit,
          access: memberWords(after),
        })
      }
      return i18n.t('organization:accessChange.memberChanged', {
        person,
        orgUnit,
        before: memberWords(before),
        after: memberWords(after),
      })
    case 'person-access':
      if (!change.after) {
        return i18n.t('organization:accessChange.sharingStopped', { item, person })
      }
      if (!change.before) {
        return i18n.t('organization:accessChange.shared', {
          item,
          person,
          access: levelWords(after),
        })
      }
      return i18n.t('organization:accessChange.sharingChanged', {
        person,
        item,
        before: levelWords(before),
        after: levelWords(after),
      })
    case 'admin':
      return after.isAdmin
        ? i18n.t('organization:accessChange.adminAdded', { person })
        : i18n.t('organization:accessChange.adminRemoved', { person })
    case 'password-reset-link':
      return i18n.t('organization:accessChange.resetLinkCreated', { person })
    case 'org-unit-access':
      if ('owningOrgUnit' in after) {
        return i18n.t('organization:accessChange.owningOrgUnitChanged', {
          item,
          before: before.owningOrgUnit,
          after: after.owningOrgUnit,
        })
      }
      return change.after
        ? i18n.t('organization:accessChange.orgUnitAccessGiven', { orgUnit, item })
        : i18n.t('organization:accessChange.orgUnitAccessRemoved', { orgUnit, item })
    case 'organization-setting':
      return settingWords(before, after)
    case 'portfolio-item':
      if (!change.before) {
        return i18n.t('organization:accessChange.itemCreated', { name: after.name })
      }
      if (!change.after) return itemDeletedWords(before)
      return i18n.t('organization:accessChange.itemRenamed', {
        before: before.name,
        after: after.name,
      })
    case 'item-libraries':
      if (!change.before) {
        return i18n.t('organization:accessChange.librarySet', { library: after.name, item })
      }
      if (!change.after) {
        return i18n.t('organization:accessChange.libraryRemoved', { library: before.name, item })
      }
      return i18n.t('organization:accessChange.libraryChanged', {
        before: before.name,
        item,
        after: after.name,
      })
    case 'org-unit':
      return [
        i18n.t('organization:accessChange.orgUnitDeleted', { name: before.name }),
        ...membersAndItems(before),
      ].join(', ')
    case 'threat-model': {
      const words = i18n.t('organization:accessChange.threatModelDeleted', {
        name: before.name,
        item,
      })
      const signed = Number(before.signedVersions ?? 0)
      return signed > 0 ? withSignedVersions(words, signed) : words
    }
    case 'control':
      return i18n.t('organization:accessChange.controlDeleted', { name: before.name, item })
    case 'risk':
      return i18n.t('organization:accessChange.riskDeleted', { name: before.name, item })
    default:
      return i18n.t('organization:accessChange.madeAChange')
  }
}

/** "Engineer", or the three levels when they match no preset. */
function levelWords(values: Values): string {
  const levels = Object.fromEntries(
    AREAS.map(({ field }) => [field, LEVELS[Number(values[field])] ?? 'invisible'])
  ) as unknown as AccessLevels
  const preset = presetOf(levels)
  if (preset !== 'custom') return PRESET_LABELS[preset]
  return i18n.t('organization:accessChange.customLevels', {
    levels: AREAS.map(({ field, label }) => `${label}: ${LEVEL_LABELS[levels[field]]}`).join(', '),
  })
}

function memberWords(values: Values): string {
  const access = levelWords(values)
  return values.isOrgUnitAdmin
    ? i18n.t('organization:accessChange.andOrgUnitAdmin', { access })
    : access
}

function itemDeletedWords(before: Values): string {
  const lines = itemDeleteLines(before as Partial<ItemDeletePreview>)
  if (lines.length === 0) {
    return i18n.t('organization:accessChange.itemDeleted', { name: before.name })
  }
  return i18n.t('organization:accessChange.itemDeletedWithContents', {
    name: before.name,
    contents: lines.join('; '),
  })
}

function membersAndItems(before: Values): string[] {
  const names = (value: unknown) => (Array.isArray(value) ? value.join(', ') : '')
  const orgUnits = names(before.orgUnits)
  const members = names(before.members)
  const items = names(before.items)
  const parts: string[] = []
  if (orgUnits) parts.push(i18n.t('organization:accessChange.withOrgUnitsBelow', { orgUnits }))
  if (members) parts.push(i18n.t('organization:accessChange.membersRemoved', { members }))
  if (items) {
    parts.push(i18n.t('organization:accessChange.itemsMoved', { items, movedTo: before.movedTo }))
  }
  return parts
}

const optionLabel = (options: SettingOption<string>[], value: unknown) =>
  options.find((option) => option.value === value)?.label ?? String(value)

function settingWords(before: Values, after: Values): string {
  const parts: string[] = []
  if ('name' in after) {
    parts.push(
      i18n.t('organization:accessChange.organizationRenamed', {
        before: before.name,
        after: after.name,
      })
    )
  }
  if ('threatModelSignoff' in after) {
    parts.push(
      i18n.t('organization:accessChange.signoffSet', {
        option: optionLabel(SIGNOFF_OPTIONS, after.threatModelSignoff),
      })
    )
  }
  if ('secondApprover' in after) {
    parts.push(
      i18n.t('organization:accessChange.secondApproverSet', {
        option: optionLabel(SECOND_APPROVER_OPTIONS, after.secondApprover),
      })
    )
  }
  if ('riskAssessmentsEnabled' in after) {
    parts.push(
      after.riskAssessmentsEnabled
        ? i18n.t('organization:accessChange.riskAssessmentsOn')
        : i18n.t('organization:accessChange.riskAssessmentsOff')
    )
  }
  if ('email' in after) {
    parts.push(
      after.email
        ? i18n.t('organization:accessChange.mailServerSet', { server: after.email })
        : i18n.t('organization:accessChange.mailServerRemoved')
    )
  }
  if (parts.length === 0) return i18n.t('organization:accessChange.settingChanged')
  return parts.join(i18n.t('organization:accessChange.and'))
}
