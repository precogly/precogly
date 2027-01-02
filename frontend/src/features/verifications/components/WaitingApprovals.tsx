import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import {
  useDecide,
  useOptOuts,
  useWaitingChanges,
  useWithdraw,
  type DecisionKind,
} from '../api/approvals'
import { CHANGE_LABELS, type ChangeRequest, type OptOut } from '../types/control'
import { approvalRight, type ApprovalRight } from './approval-rights'
import { personName } from './format'

interface WaitingRow {
  kind: DecisionKind
  decision: ChangeRequest | OptOut
  title: string
  right: ApprovalRight | null
  isMine: boolean
}

export function WaitingApprovals({
  item,
  includeChildren,
}: {
  item: PortfolioItem
  includeChildren: boolean
}) {
  const { t } = useTranslation('verifications')
  const { user } = useAuth()
  const { organization, isAdmin } = useWorkspace()
  const { data: changes = [] } = useWaitingChanges(item.id, includeChildren)
  const { data: optOuts = [] } = useOptOuts(item.id, includeChildren)
  const { data: items = [] } = usePortfolioItems()

  const toRow = (
    kind: DecisionKind,
    decision: ChangeRequest | OptOut,
    title: string,
    itemId: number
  ): WaitingRow => {
    // Approve on this item covers everything below it.
    const canApprove =
      item.myLevels?.verifications === 'approve' ||
      items.find((candidate) => candidate.id === itemId)?.myLevels?.verifications === 'approve'
    return {
      kind,
      decision,
      title,
      right: canApprove
        ? approvalRight(
            decision.submittedBy?.id,
            user?.pk,
            organization?.secondApprover,
            isAdmin
          )
        : null,
      isMine: decision.submittedBy?.id === user?.pk,
    }
  }

  const rows = [
    ...changes.map((change) =>
      toRow(
        'change-requests',
        change,
        `${CHANGE_LABELS[change.change]}: ${[change.controlLabel, change.requirementLabel]
          .filter(Boolean)
          .join(' · ')}`,
        change.decidedOnItem
      )
    ),
    ...optOuts
      .filter((optOut) => optOut.state === 'proposed')
      .map((optOut) =>
        toRow(
          'opt-outs',
          optOut,
          t('waitingApprovals.optOutOf', { itemName: optOut.itemName, controlLabel: optOut.controlLabel || optOut.requirementLabel }),
          optOut.portfolioItem
        )
      ),
  ].filter((row) => row.isMine || row.right !== null)

  if (rows.length === 0) return null

  return (
    <section className="space-y-2 rounded-md border p-3" aria-label={t('waitingApprovals.waitingForApproval')}>
      <h2 className="font-semibold">{t('waitingApprovals.waitingForApproval')}</h2>
      <ul className="divide-y">
        {rows.map((row) => (
          <WaitingRowItem key={`${row.kind}-${row.decision.id}`} row={row} />
        ))}
      </ul>
    </section>
  )
}

function WaitingRowItem({ row }: { row: WaitingRow }) {
  const { t } = useTranslation('verifications')
  const [deciding, setDeciding] = useState<boolean | null>(null)
  const withdraw = useWithdraw(row.kind)
  const { decision } = row

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div>
        <p className="font-medium">{row.title}</p>
        <p className="text-muted-foreground">
          {personName(decision.submittedBy)}, {formatDate(decision.submittedAt)}: {decision.reason}
        </p>
      </div>
      <div className="flex gap-2">
        {row.right && row.right !== 'none' && (
          <Button size="sm" onClick={() => setDeciding(true)}>
            {t('waitingRowItem.approve')}
          </Button>
        )}
        {row.right && (
          <Button size="sm" variant="outline" onClick={() => setDeciding(false)}>
            {t('waitingRowItem.rejectRequest')}
          </Button>
        )}
        {row.isMine && (
          <Button
            size="sm"
            variant="ghost"
            disabled={withdraw.isPending}
            onClick={() =>
              withdraw.mutate(decision.id, {
                onSuccess: () => toast.success(t('waitingRowItem.requestTakenBack')),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            {t('waitingRowItem.takeBack')}
          </Button>
        )}
      </div>
      {deciding !== null && (
        <DecisionDialog row={row} approve={deciding} onClose={() => setDeciding(null)} />
      )}
    </li>
  )
}

function DecisionDialog({
  row,
  approve,
  onClose,
}: {
  row: WaitingRow
  approve: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('verifications')
  const [text, setText] = useState('')
  const decide = useDecide(row.kind)
  const needsReason = approve && row.right === 'override'

  return (
    <FormDialog
      values={text}
      title={approve ? t('decisionDialog.approve') : t('decisionDialog.rejectRequest')}
      description={row.title}
      submitLabel={approve ? t('decisionDialog.approve') : t('decisionDialog.rejectRequest')}
      isPending={decide.isPending}
      canSubmit={!needsReason || text.trim() !== ''}
      error={decide.error}
      onSubmit={() =>
        decide.mutate(
          {
            id: row.decision.id,
            approve,
            ...(needsReason ? { overrideReason: text.trim() } : { comment: text.trim() }),
          },
          {
            onSuccess: () => {
              toast.success(approve ? t('decisionDialog.approved') : t('decisionDialog.requestRejected'))
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <div className="space-y-2">
        <Label htmlFor="decision-text">
          {needsReason
            ? t('decisionDialog.youAskedForThisAsAn')
            : t('decisionDialog.commentOptional')}
        </Label>
        <Textarea id="decision-text" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
    </FormDialog>
  )
}
