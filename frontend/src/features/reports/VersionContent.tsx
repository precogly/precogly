import { ListState } from '@/features/organization/components/ListState'
import { useModelReport } from './api/report-data'
import { ModelReportDocument } from './components/ModelReportDocument'

/** The full report of one version, for its read-only page. */
export function VersionContent({
  threatModelId,
  versionNumber,
}: {
  threatModelId: number
  versionNumber: number | 'review'
}) {
  const { data: report, error } = useModelReport(threatModelId, versionNumber)
  if (!report) return <ListState error={error} />
  return <ModelReportDocument report={report} type="full" />
}
