import i18n from '@/i18n'
import type { ModelReportType } from '../types/model-report'

export const TYPE_LABELS: Record<ModelReportType, string> = {
  get executive() {
    return i18n.t('reports:typeLabels.executive')
  },
  get technical() {
    return i18n.t('reports:typeLabels.technical')
  },
  get full() {
    return i18n.t('reports:typeLabels.full')
  },
  get pentest() {
    return i18n.t('reports:typeLabels.pentest')
  },
}
