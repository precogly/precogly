import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ListState } from '@/features/organization/components/ListState'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { useAssessments, useRisks } from '../api/risks'
import { assessmentPath, riskPath } from '../lib/views'
import { ASSESSMENT_STATUS_LABELS } from '../types/risk'
import { BeforeAfterMatrix } from './BeforeAfterMatrix'
import { RiskFormDialog } from './RiskFormDialog'
import { RiskTable } from './RiskTable'

export function RiskList({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation('risks')
  const [adding, setAdding] = useState(false)
  const [showRetired, setShowRetired] = useState(false)
  const { data: risks, error } = useRisks(item.id, showRetired)
  const { data: assessments = [] } = useAssessments(item.id)
  const navigate = useNavigate()
  const canWrite = ['write', 'approve'].includes(item.myLevels.riskAssessments)
  const openAssessment = assessments.find((assessment) =>
    ['draft', 'in-progress', 'completed'].includes(assessment.status)
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {openAssessment && (
          <p className="text-sm">
            <Link
              to={assessmentPath(item.id, openAssessment.id)}
              className="font-medium underline"
            >
              {openAssessment.name}
            </Link>
            <span className="text-muted-foreground">
              {' '}
              · {ASSESSMENT_STATUS_LABELS[openAssessment.status]}
            </span>
          </p>
        )}
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id="show-retired"
              checked={showRetired}
              onCheckedChange={(checked) => setShowRetired(checked === true)}
            />
            <Label htmlFor="show-retired" className="font-normal">
              {t('riskList.showRetired')}
            </Label>
          </div>
          {canWrite && (
            <Button onClick={() => setAdding(true)}>
              <Plus className="mr-1 h-4 w-4" />
              {t('riskList.risk')}
            </Button>
          )}
        </div>
      </div>

      {!risks ? (
        <ListState error={error} />
      ) : risks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('riskList.hasNoRisksYetRisksCan', { name: item.name })}
        </p>
      ) : (
        <>
          <Card>
            <CardContent>
              <RiskTable risks={risks} />
            </CardContent>
          </Card>
          <BeforeAfterMatrix risks={risks.filter((risk) => risk.status !== 'retired')} />
        </>
      )}

      {adding && (
        <RiskFormDialog
          item={item}
          onClose={() => setAdding(false)}
          onSaved={(risk) => navigate(riskPath(item.id, risk.id))}
        />
      )}
    </div>
  )
}
