import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { ListState } from '@/features/organization/components/ListState'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { formatDate } from '@/lib/format'
import { useAssessments, useChangedSince } from '../api/risks'
import { changedCount } from '../lib/labels'
import { assessmentPath } from '../lib/views'
import {
  ASSESSMENT_STATUS_LABELS,
  CADENCE_LABELS,
  CONCLUSION_LABELS,
  type Assessment,
} from '../types/risk'
import { AssessmentFormDialog } from './AssessmentFormDialog'
import { ChangedSinceList } from './ChangedSinceList'

export function AssessmentList({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['risks', 'common'])
  const [starting, setStarting] = useState(false)
  const { data: assessments, error } = useAssessments(item.id)
  const navigate = useNavigate()
  const canWrite = ['write', 'approve'].includes(item.myLevels.riskAssessments)

  if (!assessments) return <ListState error={error} />
  const approved = assessments.find((assessment) => assessment.status === 'approved')

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={() => setStarting(true)}>
            <Plus className="mr-1 h-4 w-4" />
            {t('assessmentList.assessment')}
          </Button>
        </div>
      )}
      {assessments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('assessmentList.hasNoRiskAssessmentYet', { name: item.name })}</p>
      ) : (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('assessmentList.assessment')}</TableHead>
                  <TableHead>{t('assessmentList.cadence')}</TableHead>
                  <TableHead>{t('assessmentList.risks')}</TableHead>
                  <TableHead>{t('assessmentList.overall')}</TableHead>
                  <TableHead>{t('assessmentList.conclusion')}</TableHead>
                  <TableHead>{t('common:status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assessments.map((assessment) => (
                  <AssessmentRow key={assessment.id} assessment={assessment} />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
      {approved && <ChangesSinceApproval assessment={approved} />}
      {starting && (
        <AssessmentFormDialog
          item={item}
          isFirst={assessments.length === 0}
          onClose={() => setStarting(false)}
          onSaved={(assessment) => navigate(assessmentPath(item.id, assessment.id))}
        />
      )}
    </div>
  )
}

function AssessmentRow({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation('risks')
  const submitted = assessment.status === 'approved' || assessment.status === 'completed'
  const { data: changes = [] } = useChangedSince(submitted ? assessment.id : undefined)
  return (
    <TableRow>
      <TableCell className="whitespace-normal">
        <Link
          to={assessmentPath(assessment.portfolioItem, assessment.id)}
          className="font-medium underline"
        >
          {assessment.name}
        </Link>
        <span className="block text-xs text-muted-foreground">
          {assessment.status === 'approved' || assessment.status === 'superseded'
            ? [
                t('assessmentRow.approved', { date: formatDate(assessment.decidedAt) }),
                assessment.decidedBy?.name || assessment.decidedBy?.email,
                assessment.nextReview && t('assessmentRow.nextReview', { date: formatDate(assessment.nextReview) }),
              ]
                .filter(Boolean)
                .join(' · ')
            : formatDate(assessment.performedAt)}
        </span>
      </TableCell>
      <TableCell>{CADENCE_LABELS[assessment.cadence]}</TableCell>
      <TableCell>{assessment.riskCount}</TableCell>
      <TableCell>
        {assessment.overallLevel && <SeverityBadge severity={assessment.overallLevel} />}
      </TableCell>
      <TableCell>
        {assessment.conclusion && CONCLUSION_LABELS[assessment.conclusion]}
      </TableCell>
      <TableCell>
        <Badge variant="secondary">{ASSESSMENT_STATUS_LABELS[assessment.status]}</Badge>
        {changes.length > 0 && (
          <span className="block text-xs text-muted-foreground">
            {changedCount(changes.length)}
          </span>
        )}
      </TableCell>
    </TableRow>
  )
}

function ChangesSinceApproval({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation('risks')
  const { data: changes = [] } = useChangedSince(assessment.id)
  if (changes.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t('changesSinceApproval.changedSince', { date: formatDate(assessment.decidedAt) })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ChangedSinceList itemId={assessment.portfolioItem} changes={changes} />
        <p className="text-sm text-muted-foreground">
          {t('changesSinceApproval.theNextAssessmentStartsFromThe')}
        </p>
      </CardContent>
    </Card>
  )
}
