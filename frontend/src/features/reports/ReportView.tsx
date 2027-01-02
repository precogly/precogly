/** The threat model report: of the working copy or a frozen version. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useThreatModelVersions } from '@/features/portfolio/api/item-threat-models'
import { ListState } from '@/features/organization/components/ListState'
import { useModelReport } from './api/report-data'
import { ModelReportDocument } from './components/ModelReportDocument'
import { TYPE_LABELS } from './components/report-types'
import { defaultChoice, versionLabel, type VersionChoice } from './lib/version-label'
import type { ModelReportType } from './types/model-report'

interface ReportViewProps {
  threatModelId: number
  /** The version open in the workspace. Without it, the latest one. */
  versionNumber?: number | 'review'
}

export function ReportView({ threatModelId, versionNumber }: ReportViewProps) {
  return (
    <div className="h-full flex-1 overflow-y-auto p-4">
      <PickedReport
        key={`${threatModelId}-${versionNumber}`}
        threatModelId={threatModelId}
        versionNumber={versionNumber}
      />
    </div>
  )
}

function PickedReport({ threatModelId, versionNumber }: ReportViewProps) {
  const { t } = useTranslation('reports')
  const [reportType, setReportType] = useState<ModelReportType>('executive')
  const [picked, setPicked] = useState<VersionChoice | undefined>(versionNumber)
  const versions = useThreatModelVersions(threatModelId)
  const choice = picked ?? (versions.data && defaultChoice(versions.data))
  const { data: report, error } = useModelReport(threatModelId, choice)

  if (!report || !versions.data) return <ListState error={error ?? versions.error} />

  const offered = versions.data.filter(
    (version) => version.number !== null || version.state === 'in-review'
  )

  return (
    <ModelReportDocument report={report} type={reportType}>
      <Select
        value={String(choice)}
        onValueChange={(value) =>
          setPicked(value === 'working' || value === 'review' ? value : Number(value))
        }
      >
        <SelectTrigger className="h-8 w-[260px] text-sm" aria-label={t('pickedReport.version')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="working">{versionLabel(null)}</SelectItem>
          {offered.map((version) => (
            <SelectItem key={version.id} value={String(version.number ?? 'review')}>
              {versionLabel(version)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={reportType}
        onValueChange={(value) => setReportType(value as ModelReportType)}
      >
        <SelectTrigger className="h-8 w-[170px] text-sm" aria-label={t('pickedReport.reportType')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(TYPE_LABELS).map(([type, label]) => (
            <SelectItem key={type} value={type}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </ModelReportDocument>
  )
}
