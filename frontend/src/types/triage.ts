import i18n from '@/i18n'

export const TRIAGE_STATUSES = [
  { value: 'open' as const, get label() { return i18n.t('common:triageStatuses.open') }, get description() { return i18n.t('common:triageStatuses.openDescription') } },
  { value: 'accept' as const, get label() { return i18n.t('common:triageStatuses.accept') }, get description() { return i18n.t('common:triageStatuses.acceptDescription') } },
  { value: 'mitigate' as const, get label() { return i18n.t('common:triageStatuses.mitigate') }, get description() { return i18n.t('common:triageStatuses.mitigateDescription') } },
  { value: 'delegate' as const, get label() { return i18n.t('common:triageStatuses.delegate') }, get description() { return i18n.t('common:triageStatuses.delegateDescription') } },
  { value: 'eliminate' as const, get label() { return i18n.t('common:triageStatuses.eliminate') }, get description() { return i18n.t('common:triageStatuses.eliminateDescription') } },
] as const

export type TriageStatus = (typeof TRIAGE_STATUSES)[number]['value']

export const ACTIVE_TRIAGE_STATUSES: TriageStatus[] = ['open', 'mitigate']

export function isActiveThreat(status: TriageStatus): boolean {
  return ACTIVE_TRIAGE_STATUSES.includes(status)
}

export const RATIONALE_REQUIRED_STATUSES: TriageStatus[] = ['accept', 'delegate', 'eliminate']

export const TRIAGE_STATUS_COLORS: Record<TriageStatus, string> = {
  open: 'bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-300',
  accept: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300',
  mitigate: 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300',
  delegate: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
  eliminate: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
}
