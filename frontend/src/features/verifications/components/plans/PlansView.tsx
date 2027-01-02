import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ListState } from '@/features/organization/components/ListState'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { useItemScope } from '@/features/portfolio/lib/use-item-scope'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { formatDate } from '@/lib/format'
import { usePlans } from '../../api/plans'
import { PLAN_TYPE_LABELS, type PlanCounts } from '../../types/plan'
import { personName } from '../format'
import { PlanDetail } from './PlanDetail'
import { NewPlanDialog } from './PlanDialogs'

function resultsText({ passed, failed, exploratory }: PlanCounts) {
  return (
    [
      passed && i18n.t('verifications:plansView.passed', { passed }),
      failed && i18n.t('verifications:plansView.failed', { failed }),
      exploratory && i18n.t('verifications:plansView.exploratory', { exploratory }),
    ]
      .filter(Boolean)
      .join(' · ') || '-'
  )
}

export function PlansView({ item, rowId }: { item: PortfolioItem; rowId?: string }) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const base = `/portfolio/${item.id}/verifications/plans`
  const query = searchParams.size ? `?${searchParams}` : ''

  if (Number(rowId) > 0) {
    return (
      <PlanDetail
        key={rowId}
        planId={Number(rowId)}
        item={item}
        listPath={`${base}${query}`}
        onDeleted={() => navigate(`${base}${query}`)}
      />
    )
  }
  return <PlanList item={item} />
}

function PlanList({ item }: { item: PortfolioItem }) {
  const { t } = useTranslation(['verifications', 'common'])
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const { data: items = [] } = usePortfolioItems()
  const hasChildren = items.some((candidate) => candidate.parent === item.id)
  const includeChildren = hasChildren && searchParams.get('children') !== '0'
  const showClosed = searchParams.get('closed') === '1'
  const { data: allPlans, error } = usePlans(item.id, includeChildren, showClosed)
  const itemScope = useItemScope(item)
  const plans = allPlans?.filter((plan) => itemScope.covers(plan.portfolioItem))

  const level = item.myLevels?.verifications
  const canWrite = level === 'write' || level === 'approve'
  const base = `/portfolio/${item.id}/verifications/plans`
  const query = searchParams.size ? `?${searchParams}` : ''
  const setParameter = (name: string, value: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (value === null) next.delete(name)
    else next.set(name, value)
    setSearchParams(next, { replace: true })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        {hasChildren && (
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox
              checked={includeChildren}
              onCheckedChange={(checked) =>
                setParameter('children', checked === true ? null : '0')
              }
            />
            {t('planList.includeChildItems')}
          </Label>
        )}
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={showClosed}
            onCheckedChange={(checked) => setParameter('closed', checked === true ? '1' : null)}
          />
          {t('planList.showClosed')}
        </Label>
        <div className="ml-auto flex items-center gap-2">
          <CopyLinkButton path={itemScope.linkTo(base)} />
          {canWrite && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="mr-1 h-4 w-4" />
              {t('planList.plan')}
            </Button>
          )}
        </div>
      </div>
      {!plans ? (
        <ListState error={error} />
      ) : plans.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {showClosed ? t('planList.noPlansYet') : t('planList.noOpenPlans')}
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('planList.plan')}</TableHead>
              <TableHead>{t('common:type')}</TableHead>
              {includeChildren && <TableHead>{t('planList.item')}</TableHead>}
              <TableHead>{t('planList.progress')}</TableHead>
              <TableHead>{t('planList.results')}</TableHead>
              <TableHead>{t('common:owner')}</TableHead>
              <TableHead>{t('planList.due')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {plans.map((plan) => (
              <TableRow key={plan.id}>
                <TableCell className="whitespace-normal">
                  <Link
                    className="text-primary underline-offset-4 hover:underline"
                    to={`${base}/${plan.id}${query}`}
                  >
                    {plan.name}
                  </Link>
                </TableCell>
                <TableCell>{PLAN_TYPE_LABELS[plan.type]}</TableCell>
                {includeChildren && <TableCell>{plan.itemName}</TableCell>}
                <TableCell>
                  {plan.counts.tests === 0
                    ? t('planList.noTestsYet')
                    : t('planList.ofReviewed', { reviewed: plan.counts.reviewed, tests: plan.counts.tests })}
                  {plan.counts.awaitingReview > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {t('planList.waitingForReview', { awaitingReview: plan.counts.awaitingReview })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">{resultsText(plan.counts)}</TableCell>
                <TableCell>{personName(plan.ownerPerson) || '-'}</TableCell>
                <TableCell>
                  {plan.closedAt
                    ? t('planList.closed', { date: formatDate(plan.closedAt) })
                    : formatDate(plan.dueDate) || '-'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {creating && (
        <NewPlanDialog
          item={item}
          onCreated={(planId) => navigate(`${base}/${planId}${query}`)}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}
