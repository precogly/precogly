/** One scale for threats and risks. backend/apps/threats/severity.py */

import i18n from '@/i18n'

export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'negligible'] as const

export type Severity = (typeof SEVERITIES)[number]

export const SEVERITY_LABELS: Record<Severity, string> = {
  get critical() {
    return i18n.t('common:severityLabels.critical')
  },
  get high() {
    return i18n.t('common:severityLabels.high')
  },
  get medium() {
    return i18n.t('common:severityLabels.medium')
  },
  get low() {
    return i18n.t('common:severityLabels.low')
  },
  get negligible() {
    return i18n.t('common:severityLabels.negligible')
  },
}

export const SEVERITY_CLASSES: Record<Severity, string> = {
  critical: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  high: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
  medium: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300',
  low: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  negligible: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300',
}
