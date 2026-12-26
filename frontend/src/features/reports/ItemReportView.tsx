import { ListState } from '@/features/organization/components/ListState'
import { formatDay } from '@/features/portfolio/lib/figures'
import { useItemReport } from './api/report-data'
import { ReportDocument } from './components/ReportDocument'
import { itemReportParts } from './lib/item-report-parts'

export function ItemReportView({ itemId }: { itemId: number }) {
  const { data: report, error } = useItemReport(itemId)
  if (!report) return <ListState error={error} />
  return (
    <ReportDocument
      title={`${report.item.name}: item report`}
      subtitle={`Made on ${formatDay(report.generatedAt)}. It holds what you can see.`}
      fileName={`${report.item.name} item report`}
      parts={itemReportParts(report)}
    />
  )
}
