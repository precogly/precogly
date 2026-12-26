/** The wording of the organization's settings, from the design. */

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
    label: 'Team attests',
    explanation:
      'Anyone with Write on Threat Models attests a version. Security can review any version; a review never holds it up. Most organizations.',
  },
  {
    value: 'security-approves',
    label: 'Security approves',
    explanation:
      'A version is submitted, and someone with Approve on Threat Models approves it. Banks and others that need a security gate.',
  },
]

export const SECOND_APPROVER_OPTIONS: SettingOption<SecondApprover>[] = [
  {
    value: 'off',
    label: 'Off',
    explanation:
      'Anyone with Approve can approve their own submission. Suits one security engineer.',
  },
  {
    value: 'admin-override',
    label: 'On, Admin may override',
    explanation:
      'A second person approves; an Admin can approve their own with a written reason. Most organizations.',
  },
  {
    value: 'strict',
    label: 'Strict',
    explanation: 'Always a second person. Banks and other regulated companies.',
  },
]

export function shortDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function lastChangeText(lastChange: NonNullable<Organization['lastChange']>): string {
  return `Last change: ${lastChange.changedBy}, ${shortDate(lastChange.createdAt)}`
}
