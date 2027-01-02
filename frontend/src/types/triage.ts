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
