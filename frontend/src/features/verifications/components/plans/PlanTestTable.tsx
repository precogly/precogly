import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDate } from '@/lib/format'
import type { Evidence } from '../../types/evidence'
import { EvidenceLinks } from '../evidence/EvidenceLinks'
import { personName } from '../format'
import { hasFailed, testActions, type TestAction, type TestRights } from './plan-tests'

const STATE_LABELS = {
  get open() {
    return i18n.t('verifications:stateLabels.open')
  },
  get 'awaiting-review'() {
    return i18n.t('verifications:stateLabels.awaitingReview')
  },
  get reviewed() {
    return i18n.t('verifications:stateLabels.reviewed')
  },
}

const ACTION_LABELS: Record<TestAction, string> = {
  get record() {
    return i18n.t('verifications:actionLabels.record')
  },
  get edit() {
    return i18n.t('verifications:actionLabels.edit')
  },
  get review() {
    return i18n.t('verifications:actionLabels.review')
  },
  get retest() {
    return i18n.t('verifications:actionLabels.retest')
  },
  get requirement() {
    return i18n.t('verifications:actionLabels.requirement')
  },
  get remove() {
    return i18n.t('verifications:actionLabels.remove')
  },
}

export function PlanTestTable({
  tests,
  rightsOn,
  onAction,
}: {
  tests: Evidence[]
  rightsOn: (portfolioItemId: number) => TestRights
  onAction: (action: TestAction, test: Evidence) => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('planTestTable.test')}</TableHead>
          <TableHead>{t('planTestTable.item')}</TableHead>
          <TableHead>{t('planTestTable.requirements')}</TableHead>
          <TableHead>{t('common:controls')}</TableHead>
          <TableHead>{t('planTestTable.recordedBy')}</TableHead>
          <TableHead>{t('common:status')}</TableHead>
          <TableHead>{t('planTestTable.result')}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {tests.map((test) => (
          <TableRow key={test.id}>
            <TableCell className="min-w-48 whitespace-normal">
              {test.name}
              {test.text && (
                <p className="line-clamp-3 text-xs text-muted-foreground">{test.text}</p>
              )}
              <EvidenceLinks links={test.links} />
            </TableCell>
            <TableCell className="whitespace-normal">{test.itemName}</TableCell>
            <TableCell className="whitespace-normal">
              {test.isExploratory
                ? t('planTestTable.exploratory')
                : test.targets
                    .filter((target) => target.requirement)
                    .map((target) => target.label)
                    .join(', ') || '-'}
            </TableCell>
            <TableCell>
              {test.targets
                .filter((target) => target.control)
                .map((target) => target.label)
                .join(', ') || '-'}
            </TableCell>
            <TableCell>{personName(test.addedBy) || '-'}</TableCell>
            <TableCell>{STATE_LABELS[test.state]}</TableCell>
            <TableCell className="whitespace-normal">
              <Result test={test} />
            </TableCell>
            <TableCell>
              <div className="flex justify-end gap-1">
                {testActions(test, rightsOn(test.portfolioItem)).map((action) => (
                  <Button
                    key={action}
                    size="sm"
                    variant={action === 'remove' ? 'ghost' : 'outline'}
                    onClick={() => onAction(action, test)}
                  >
                    {ACTION_LABELS[action]}
                  </Button>
                ))}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function Result({ test }: { test: Evidence }) {
  const { t } = useTranslation('verifications')
  if (test.state !== 'reviewed') return <>-</>
  return (
    <>
      {!test.isExploratory && (
        <span className={hasFailed(test) ? 'font-medium text-destructive' : ''}>
          {hasFailed(test) ? t('result.failed') : t('result.passed')} {formatDate(test.reviewedAt)}
        </span>
      )}
      {test.isExploratory && test.createdRequirements.length === 0 && t('result.reviewedNoRequirement')}
      {test.createdRequirements.map((requirement) => (
        <Link
          key={requirement.id}
          className="block text-primary underline-offset-4 hover:underline"
          to={`/portfolio/${test.portfolioItem}/verifications/requirements/${requirement.id}`}
        >
          {t('result.ledToRequirement', { code: requirement.code })}
        </Link>
      ))}
      {test.targets
        .filter((target) => target.comment)
        .map((target) => (
          <p key={target.id} className="text-xs text-muted-foreground">
            &quot;{target.comment}&quot;
          </p>
        ))}
    </>
  )
}
