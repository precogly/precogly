import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, Download, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { ListState } from '@/features/organization/components/ListState'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { downloadFile } from '../api/download'
import { useAssessment, useAssessmentRisks, useDeleteAssessment } from '../api/risks'
import { assessmentActions } from '../lib/assessments'
import { wordLabel } from '../lib/labels'
import { assessmentListPath, assessmentPath } from '../lib/views'
import { ASSESSMENT_STATUS_LABELS, CADENCE_LABELS, type Assessment } from '../types/risk'
import { AssessmentFormDialog } from './AssessmentFormDialog'
import { ConcludeDialog } from './ConcludeDialog'
import { ApproveDialog, RequestChangesDialog } from './DecisionDialogs'
import { FrozenAssessment } from './FrozenAssessment'
import { OpenAssessmentRisks } from './OpenAssessmentRisks'

export function AssessmentDetailView({
  item,
  assessmentId,
}: {
  item: PortfolioItem
  assessmentId: number
}) {
  const { data: assessment, error } = useAssessment(assessmentId)

  if (error instanceof ApiError && error.status === 404) return <NotFoundNotice />
  if (!assessment) return <ListState error={error} />
  if (assessment.portfolioItem !== item.id) return <NotFoundNotice />
  return <AssessmentContent item={item} assessment={assessment} />
}

type OpenDialog = 'edit' | 'delete' | 'conclude' | 'approve' | 'request-changes' | null

function AssessmentContent({
  item,
  assessment,
}: {
  item: PortfolioItem
  assessment: Assessment
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const { data: covered, error } = useAssessmentRisks(assessment.id)
  const remove = useDeleteAssessment()
  const navigate = useNavigate()
  const actions = assessmentActions(assessment)
  // The download embeds threats, so it needs Threat Models too.
  const canDownload = actions.download && item.myLevels.threatModels !== 'invisible'
  const close = () => setDialog(null)

  const download = () =>
    downloadFile(
      `/risk-assessments/${assessment.id}/export/cyclonedx/`,
      'risk-assessment.cdx.json'
    ).catch((downloadError) => toast.error(errorMessage(downloadError)))

  return (
    <div className="space-y-4">
      <Link
        to={assessmentListPath(item.id)}
        className="flex w-fit items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        {t('assessmentContent.assessments')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">{assessment.name}</h2>
        <Badge variant="secondary">{ASSESSMENT_STATUS_LABELS[assessment.status]}</Badge>
        <div className="ml-auto flex flex-wrap gap-2">
          <CopyLinkButton path={assessmentPath(item.id, assessment.id)} />
          {canDownload && (
            <Button size="sm" variant="outline" onClick={download}>
              <Download className="mr-1 h-4 w-4" />
              {t('assessmentContent.cycloneDx')}
            </Button>
          )}
          {actions.change && (
            <>
              <Button size="sm" variant="outline" onClick={() => setDialog('edit')}>
                <Pencil className="mr-1 h-4 w-4" />
                {t('common:edit')}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('assessmentContent.deleteTheAssessment')}
                onClick={() => setDialog('delete')}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
              <Button size="sm" disabled={!covered} onClick={() => setDialog('conclude')}>
                {t('assessmentContent.conclude')}
              </Button>
            </>
          )}
          {actions.decide && (
            <>
              <Button size="sm" variant="outline" onClick={() => setDialog('request-changes')}>
                {t('assessmentContent.requestChanges')}
              </Button>
              <Button size="sm" onClick={() => setDialog('approve')}>
                {t('assessmentContent.approve')}
              </Button>
            </>
          )}
        </div>
      </div>

      <p className="text-sm text-muted-foreground">
        {[
          assessment.types.map(wordLabel).join(', '),
          CADENCE_LABELS[assessment.cadence],
          formatDate(assessment.performedAt),
          assessment.assessors.length > 0 &&
            t('assessmentContent.assessors', { map: assessment.assessors.map((person) => person.name || person.email).join(', ') }),
          assessment.triggeredBy.length > 0 &&
            t('assessmentContent.triggeredBy', { map: assessment.triggeredBy.map((trigger) => trigger.label).join(', ') }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {assessment.scope && <p className="whitespace-pre-wrap text-sm">{assessment.scope}</p>}

      {!assessment.isFrozen && assessment.decisionComment && (
        <p className="rounded-md border p-3 text-sm">
          {t('assessmentContent.askedForChanges', { name: assessment.decidedBy?.name || assessment.decidedBy?.email, decisionComment: assessment.decisionComment })}
        </p>
      )}

      {!covered ? (
        <ListState error={error} />
      ) : covered.frozen ? (
        <FrozenAssessment assessment={assessment} covered={covered} />
      ) : (
        <OpenAssessmentRisks
          assessment={assessment}
          covered={covered}
          canChange={actions.change}
        />
      )}

      {dialog === 'edit' && (
        <AssessmentFormDialog item={item} assessment={assessment} onClose={close} />
      )}
      {dialog === 'conclude' && covered && !covered.frozen && (
        <ConcludeDialog assessment={assessment} covered={covered} onClose={close} />
      )}
      {dialog === 'approve' && <ApproveDialog assessment={assessment} onClose={close} />}
      {dialog === 'request-changes' && (
        <RequestChangesDialog assessment={assessment} onClose={close} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('assessmentContent.deleteThisAssessment')}
          description={t('assessmentContent.theRisksStayOnlyThisAssessment')}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(assessment.id, {
              onSuccess: () => navigate(assessmentListPath(item.id)),
            })
          }
          onClose={() => {
            remove.reset()
            close()
          }}
        />
      )}
    </div>
  )
}
