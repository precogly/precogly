/** The wording of the organization's settings, from the design. */

import i18n from '@/i18n'
import { formatDate } from '@/lib/format'
import type {
  Organization,
  SecondApprover,
  ThreatModelSignoff,
} from '@/features/organization/types/organization'

export interface SettingOption<Value> {
  value: Value
  label: string
  explanation: string
}

export const SIGNOFF_OPTIONS: SettingOption<ThreatModelSignoff>[] = [
  {
    value: 'team-attests',
    get label() {
      return i18n.t('organization:signoffOptions.teamAttests')
    },
    get explanation() {
      return i18n.t('organization:signoffOptions.teamAttestsExplanation')
    },
  },
  {
    value: 'security-approves',
    get label() {
      return i18n.t('organization:signoffOptions.securityApproves')
    },
    get explanation() {
      return i18n.t('organization:signoffOptions.securityApprovesExplanation')
    },
  },
]

export const SECOND_APPROVER_OPTIONS: SettingOption<SecondApprover>[] = [
  {
    value: 'off',
    get label() {
      return i18n.t('organization:secondApproverOptions.off')
    },
    get explanation() {
      return i18n.t('organization:secondApproverOptions.offExplanation')
    },
  },
  {
    value: 'admin-override',
    get label() {
      return i18n.t('organization:secondApproverOptions.adminOverride')
    },
    get explanation() {
      return i18n.t('organization:secondApproverOptions.adminOverrideExplanation')
    },
  },
  {
    value: 'strict',
    get label() {
      return i18n.t('organization:secondApproverOptions.strict')
    },
    get explanation() {
      return i18n.t('organization:secondApproverOptions.strictExplanation')
    },
  },
]

export function lastChangeText(lastChange: NonNullable<Organization['lastChange']>): string {
  return i18n.t('organization:organizationSettings.lastChange', { changedBy: lastChange.changedBy, date: formatDate(lastChange.createdAt) })
}
