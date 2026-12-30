import { useTranslation } from 'react-i18next'
import { ListState } from '@/features/organization/components/ListState'
import { formatDate } from '@/lib/format'
import { useItemReport } from './api/report-data'
import { ReportDocument } from './components/ReportDocument'
import { itemReportParts } from './lib/item-report-parts'

export function ItemReportView({ itemId }: { itemId: number }) {
  const { t } = useTranslation('reports')
  const { data: report, error } = useItemReport(itemId)
  if (!report) return <ListState error={error} />
  return (
    <ReportDocument
      title={t('itemReportView.itemReport', { name: report.item.name })}
      subtitle={t('itemReportView.madeOnItHoldsWhatYou', { date: formatDate(report.generatedAt) })}
      fileName={t('itemReportView.fileName', { name: report.item.name })}
      parts={itemReportParts(report)}
    />
  )
}
