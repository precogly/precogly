import type { ReactNode } from 'react'
import { formatDay } from '@/features/portfolio/lib/figures'
import { modelReportParts } from '../lib/model-report-parts'
import { versionLabel } from '../lib/version-label'
import type { ModelReport, ModelReportType } from '../types/model-report'
import { ReportDocument } from './ReportDocument'
import { TYPE_LABELS } from './report-types'

export function ModelReportDocument({
  report,
  type,
  children,
}: {
  report: ModelReport
  type: ModelReportType
  children?: ReactNode
}) {
  return (
    <ReportDocument
      title={report.name}
      subtitle={`${TYPE_LABELS[type]} report · ${versionLabel(report.version)} · control status as of ${formatDay(report.generatedAt)}`}
      fileName={`${report.name} ${report.version?.number ? `v${report.version.number}` : ''} ${type} report`.replace(/\s+/g, ' ')}
      parts={modelReportParts(report, type)}
    >
      {children}
    </ReportDocument>
  )
}
