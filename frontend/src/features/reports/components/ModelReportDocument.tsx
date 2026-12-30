import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { modelReportParts } from '../lib/model-report-parts'
import { versionLabel } from '../lib/version-label'
import type { ModelReport, ModelReportType } from '../types/model-report'
import { ReportDocument } from './ReportDocument'
import { TYPE_LABELS } from './report-types'
import { formatDate } from '@/lib/format'

export function ModelReportDocument({
  report,
  type,
  children,
}: {
  report: ModelReport
  type: ModelReportType
  children?: ReactNode
}) {
  const { t } = useTranslation('reports')
  return (
    <ReportDocument
      title={report.name}
      subtitle={t('modelReportDocument.reportControlStatusAsOf', { type: TYPE_LABELS[type], versionLabel: versionLabel(report.version), date: formatDate(report.generatedAt) })}
      fileName={`${report.name} ${report.version?.number ? `v${report.version.number}` : ''} ${type} report`.replace(/\s+/g, ' ')}
      parts={modelReportParts(report, type)}
    >
      {children}
    </ReportDocument>
  )
}
