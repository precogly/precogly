import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ListState } from '@/features/organization/components/ListState'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { useEvidenceList } from '../../api/evidence'
import {
  useAddTests,
  useClosePlan,
  useDeletePlan,
  usePlan,
  useRemoveTest,
} from '../../api/plans'
import type { Evidence } from '../../types/evidence'
import { PLAN_TYPE_LABELS, type Plan } from '../../types/plan'
import { AddEvidenceDialog } from '../evidence/AddEvidenceDialog'
import { ReviewEvidenceDialog } from '../evidence/ReviewEvidenceDialog'
import { personName } from '../format'
import { RequirementFormDialog } from '../requirements/RequirementFormDialog'
import { AddTestDialog, EditPlanDialog } from './PlanDialogs'
import { retestOf, type TestAction } from './plan-tests'
import { PlanTestTable } from './PlanTestTable'

export function PlanDetail({
  planId,
  item,
  listPath,
  onDeleted,
}: {
  planId: number
  item: PortfolioItem
  listPath: string
  onDeleted: () => void
}) {
  const { t } = useTranslation('verifications')
  const { data: plan, error } = usePlan(planId)

  return (
    <div className="space-y-4">
      <Link className="text-sm text-primary underline-offset-4 hover:underline" to={listPath}>
        {t('planDetail.allPlans')}
      </Link>
      {plan ? (
        <PlanBody plan={plan} item={item} onDeleted={onDeleted} />
      ) : error instanceof ApiError && error.status === 404 ? (
        <NotFoundNotice />
      ) : (
        <ListState error={error} />
      )}
    </div>
  )
}

type OpenDialog =
  | { kind: 'edit-plan' | 'add-test' | 'close' | 'delete' }
  | { kind: 'record' | 'edit' | 'review' | 'requirement' | 'remove'; test: Evidence }
  | null

function PlanBody({
  plan,
  item,
  onDeleted,
}: {
  plan: Plan
  item: PortfolioItem
  onDeleted: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const { user } = useAuth()
  const { data: items = [] } = usePortfolioItems()
  const { data: tests, error } = useEvidenceList(`plan=${plan.id}`)
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const addTests = useAddTests()
  const close = useClosePlan()
  const remove = useDeletePlan()
  const removeTest = useRemoveTest()
  const done = () => setDialog(null)

  const levelOn = (itemId: number) =>
    (itemId === item.id ? item : items.find((candidate) => candidate.id === itemId))?.myLevels
      ?.verifications
  const writes = (itemId: number) => ['write', 'approve'].includes(levelOn(itemId) ?? '')
  const isClosed = !!plan.closedAt
  const canWrite = writes(plan.portfolioItem)
  const { counts } = plan
  const unreviewed = counts.tests - counts.reviewed

  const rightsOn = (itemId: number) => ({
    userId: user?.pk,
    canWrite: writes(itemId),
    canApprove: levelOn(itemId) === 'approve',
    canManage: plan.canManage,
    isClosed,
  })

  const act = (action: TestAction, test: Evidence) => {
    if (action !== 'retest') {
      setDialog({ kind: action, test })
      return
    }
    addTests.mutate(
      { planId: plan.id, tests: [retestOf(test)] },
      {
        onSuccess: () => toast.success(t('planBody.retestAdded')),
        onError: (failure) => toast.error(errorMessage(failure)),
      }
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        <Badge variant="secondary">{PLAN_TYPE_LABELS[plan.type]}</Badge>
        {isClosed && <Badge variant="outline">{t('planBody.closed', { date: formatDate(plan.closedAt) })}</Badge>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <CopyLinkButton path={`/plans/${plan.id}`} />
          {plan.canManage && !isClosed && (
            <>
              <Button size="sm" variant="outline" onClick={() => setDialog({ kind: 'edit-plan' })}>
                {t('common:edit')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={unreviewed > 0}
                title={unreviewed > 0 ? t('planBody.reviewOrRemoveEveryTestFirst') : undefined}
                onClick={() => setDialog({ kind: 'close' })}
              >
                {t('planBody.closePlan')}
              </Button>
            </>
          )}
          {plan.canManage && counts.reviewed === 0 && (
            <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'delete' })}>
              {t('common:delete')}
            </Button>
          )}
          {canWrite && !isClosed && (
            <Button size="sm" onClick={() => setDialog({ kind: 'add-test' })}>
              <Plus className="mr-1 h-4 w-4" />
              {t('planBody.test')}
            </Button>
          )}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {[
          plan.itemName,
          plan.ownerPerson && t('planBody.owner', { personName: personName(plan.ownerPerson) }),
          plan.dueDate && t('planBody.due', { date: formatDate(plan.dueDate) }),
          t('planBody.ofReviewed', { reviewed: counts.reviewed, tests: counts.tests }),
          counts.awaitingReview > 0 && t('planBody.waitingForReview', { awaitingReview: counts.awaitingReview }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {plan.description && <p className="whitespace-pre-wrap text-sm">{plan.description}</p>}
      {!tests ? (
        <ListState error={error} />
      ) : tests.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t('planBody.noTestsYet')}</p>
      ) : (
        <PlanTestTable tests={tests} rightsOn={rightsOn} onAction={act} />
      )}

      {dialog?.kind === 'edit-plan' && <EditPlanDialog plan={plan} onClose={done} />}
      {dialog?.kind === 'add-test' && <AddTestDialog plan={plan} onClose={done} />}
      {(dialog?.kind === 'record' || dialog?.kind === 'edit') && (
        <AddEvidenceDialog
          portfolioItemId={dialog.test.portfolioItem}
          test={dialog.test.id}
          onClose={done}
        />
      )}
      {dialog?.kind === 'review' && (
        <ReviewEvidenceDialog evidenceId={dialog.test.id} onClose={done} />
      )}
      {dialog?.kind === 'requirement' && (
        <RequirementFormDialog
          portfolioItemId={dialog.test.portfolioItem}
          fromTest={dialog.test}
          onClose={done}
        />
      )}
      {dialog?.kind === 'remove' && (
        <ConfirmDialog
          title={t('planBody.removeTheTest')}
          description={t('planBody.andAnythingRecordedOnItIs', { name: dialog.test.name })}
          confirmLabel={t('common:remove')}
          isPending={removeTest.isPending}
          error={removeTest.error}
          onConfirm={() => removeTest.mutate(dialog.test.id, { onSuccess: done })}
          onClose={done}
        />
      )}
      {dialog?.kind === 'close' && (
        <FormDialog
          title={t('planBody.close', { name: plan.name })}
          description={t('planBody.ofTestsReviewedPassedFailed', { reviewed: counts.reviewed, tests: counts.tests, passed: counts.passed, failed: counts.failed, exploratory: counts.exploratory })}
          submitLabel={t('planBody.closePlan')}
          isPending={close.isPending}
          error={close.error}
          onSubmit={() =>
            close.mutate(plan.id, {
              onSuccess: () => {
                toast.success(t('planBody.planClosed'))
                done()
              },
            })
          }
          onClose={done}
        >
          {null}
        </FormDialog>
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={t('planBody.delete', { name: plan.name })}
          description={t('planBody.thePlanAndItsTestsAre')}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(plan.id, {
              onSuccess: () => {
                toast.success(t('planBody.planDeleted'))
                onDeleted()
              },
            })
          }
          onClose={done}
        />
      )}
    </>
  )
}
