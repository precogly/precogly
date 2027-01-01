import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { ItemTabProps } from '@/features/portfolio/types/portfolio'
import { useAssessments, useRisks } from '../api/risks'
import { assessmentListPath, riskListPath, riskTabView } from '../lib/views'
import { AssessmentDetailView } from './AssessmentDetailView'
import { AssessmentList } from './AssessmentList'
import { RiskDetailView } from './RiskDetailView'
import { RiskList } from './RiskList'

export function ItemRiskAssessmentsTab({ item, view, rowId }: ItemTabProps) {
  const { t } = useTranslation('risks')
  const shown = riskTabView(view, rowId)
  const { data: risks } = useRisks(item.id)
  const { data: assessments } = useAssessments(item.id)

  if (shown.list === 'risks' && shown.riskId) {
    return <RiskDetailView key={shown.riskId} item={item} riskId={shown.riskId} />
  }
  if (shown.list === 'assessments' && shown.assessmentId) {
    return (
      <AssessmentDetailView
        key={shown.assessmentId}
        item={item}
        assessmentId={shown.assessmentId}
      />
    )
  }

  const lists = [
    { id: 'risks', label: t('itemRiskAssessmentsTab.risks'), count: risks?.length, path: riskListPath(item.id) },
    {
      id: 'assessments',
      label: t('itemRiskAssessmentsTab.assessments'),
      count: assessments?.length,
      path: assessmentListPath(item.id),
    },
  ]

  return (
    <div className="space-y-4">
      <nav aria-label={t('itemRiskAssessmentsTab.riskAssessments')} className="flex gap-2">
        {lists.map((list) => (
          <Button
            key={list.id}
            asChild
            size="sm"
            variant={shown.list === list.id ? 'secondary' : 'ghost'}
          >
            <Link to={list.path} aria-current={shown.list === list.id ? 'page' : undefined}>
              {list.label}
              {list.count !== undefined && ` (${list.count})`}
            </Link>
          </Button>
        ))}
      </nav>
      {shown.list === 'risks' ? <RiskList item={item} /> : <AssessmentList item={item} />}
    </div>
  )
}
