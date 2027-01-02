import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { ListState } from '@/features/organization/components/ListState'
import { useDiscardPrompt } from '@/features/organization/components/use-discard-prompt'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/error-message'
import { ownerLabel } from '@/lib/owner-label'
import { formatDate } from '@/lib/format'
import { announceChange, useEndOptOut, useRequestOptOut } from '../../api/approvals'
import {
  useCloseRequirement,
  useDeleteRequirement,
  useReopenRequirement,
  useRequirement,
  useWaitingRequirementChange,
} from '../../api/requirements'
import {
  PRIORITY_LABELS,
  type Requirement,
  type RequirementItemStatus,
  type RequirementStatus,
} from '../../types/requirement'
import { ActivityList } from '../ActivityList'
import { ReasonDialog } from '../controls/ReasonDialog'
import { EvidenceSection } from '../evidence/EvidenceSection'
import { personName, requirementLabel } from '../format'
import { WaitingApprovals } from '../WaitingApprovals'
import { RequirementControls } from './RequirementControls'
import { RequirementFormDialog } from './RequirementFormDialog'
import { RequirementStatusBadge } from './RequirementStatusBadge'

/**
 * Accepted evidence on a requirement alone never makes it Met. A Failing one gets no
 * hint: its own failed test is answered here, a failed control over there.
 */
const EVIDENCE_HINTS: Partial<Record<RequirementStatus, string>> = {
  get 'no-control'() {
    return i18n.t('verifications:evidenceHints.noControl')
  },
  get 'not-checked'() {
    return i18n.t('verifications:evidenceHints.notChecked')
  },
}

export function RequirementDrawer({
  requirementId,
  item,
  acrossItems,
  onOpenControl,
  onClose,
}: {
  requirementId: number
  item: PortfolioItem
  /** Its status on the items below, when the list rolls them up. */
  acrossItems: RequirementItemStatus[]
  onOpenControl: (controlId: number) => void
  onClose: () => void
}) {
  const { t } = useTranslation('verifications')
  const { data: requirement, error } = useRequirement(requirementId, item.id)
  const [hasDraft, setHasDraft] = useState(false)
  const { requestClose, prompt } = useDiscardPrompt(hasDraft, onClose)

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="block space-y-5 sm:max-w-3xl">
        {requirement ? (
          <DrawerBody
            requirement={requirement}
            item={item}
            acrossItems={acrossItems}
            onOpenControl={onOpenControl}
            onDraftChange={setHasDraft}
            onClose={onClose}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('requirementDrawer.requirement')}</DialogTitle>
              <DialogDescription className="sr-only">{t('requirementDrawer.oneRequirement')}</DialogDescription>
            </DialogHeader>
            {error instanceof ApiError && error.status === 404 ? (
              <NotFoundNotice />
            ) : (
              <ListState error={error} />
            )}
          </>
        )}
        {prompt}
      </DialogContent>
    </Dialog>
  )
}

function DrawerBody({
  requirement,
  item,
  acrossItems,
  onOpenControl,
  onDraftChange,
  onClose,
}: {
  requirement: Requirement
  item: PortfolioItem
  acrossItems: RequirementItemStatus[]
  onOpenControl: (controlId: number) => void
  onDraftChange: (hasDraft: boolean) => void
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const level = item.myLevels?.verifications
  const canWrite = level === 'write' || level === 'approve'
  // Only its own item's level is known here: elsewhere it is changed over there.
  const isOwn = requirement.portfolioItem === item.id
  const owningItem = item.path?.find((above) => above.id === requirement.portfolioItem)
  const label = requirementLabel({
    code: requirement.code,
    framework: requirement.frameworkName,
  })
  const frameworkItem =
    requirement.frameworkFromItem?.id !== item.id ? requirement.frameworkFromItem : null
  const elsewhere = acrossItems.filter((entry) => entry.portfolioItem !== item.id)

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {label} {requirement.name}
        </DialogTitle>
        <DialogDescription className="sr-only">{t('drawerBody.requirementOn', { name: item.name })}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          {requirement.status && <RequirementStatusBadge status={requirement.status} />}
          {requirement.closedAt && <span className="text-sm text-muted-foreground">{t('drawerBody.closed')}</span>}
          {isOwn && canWrite && <RequirementActions requirement={requirement} onDeleted={onClose} />}
          <CopyLinkButton path={`/items/${item.id}/requirements/${requirement.id}`} />
        </div>
      </DialogHeader>
      <RequirementWaiting requirement={requirement} item={item} />
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
        <Fact term={t('drawerBody.source')}>
          {requirement.source === 'framework' && requirement.frameworkName}
          {requirement.source === 'written' && t('drawerBody.written')}
          {requirement.source === 'threat' && t('drawerBody.threat', { sourceLabel: requirement.sourceLabel })}
          {requirement.source === 'test' && t('drawerBody.test', { sourceLabel: requirement.sourceLabel })}
          {requirement.sourceDeletedAt &&
            ` ${t('drawerBody.sourceDeleted', { date: formatDate(requirement.sourceDeletedAt) })}`}
          {owningItem && ` · ${t('drawerBody.inheritedFrom', { name: owningItem.name })}`}
          {frameworkItem && ` · ${t('drawerBody.inheritedFrom', { name: frameworkItem.name })}`}
        </Fact>
        <Fact term={t('drawerBody.item')}>{item.name}</Fact>
        {requirement.priority && <Fact term={t('common:priority')}>{PRIORITY_LABELS[requirement.priority]}</Fact>}
        {ownerLabel(requirement) && <Fact term={t('common:owner')}>{ownerLabel(requirement)}</Fact>}
        {requirement.description && <Fact term={t('common:description')}>{requirement.description}</Fact>}
        {requirement.rationale && <Fact term={t('drawerBody.rationale')}>{requirement.rationale}</Fact>}
        {requirement.acceptanceCriteria.length > 0 && (
          <Fact term={t('drawerBody.acceptanceCriteria')}>
            <ul className="list-disc pl-4">
              {requirement.acceptanceCriteria.map((criterion, position) => (
                <li key={position}>{criterion.description}</li>
              ))}
            </ul>
          </Fact>
        )}
        {requirement.threats.length > 0 && (
          <Fact term={t('drawerBody.addresses')}>
            {requirement.threats.map((threat) => (
              <Link
                key={threat.id}
                className="block text-primary underline-offset-4 hover:underline"
                to={`/threat-models/${threat.threatModel}/threats/${threat.displayNumber}`}
              >
                {threat.displayNumber} {threat.name} · {threat.threatModelName}
              </Link>
            ))}
          </Fact>
        )}
        {requirement.closedAt && (
          <Fact term={t('drawerBody.closed')}>
            {formatDate(requirement.closedAt)}: {requirement.closedReason}
          </Fact>
        )}
      </dl>
      {owningItem && level !== 'invisible' && (
        <Link
          className="block text-sm text-primary underline-offset-4 hover:underline"
          to={`/portfolio/${owningItem.id}/verifications/requirements/${requirement.id}`}
        >
          {t('drawerBody.openOnItem', { name: owningItem.name })}
        </Link>
      )}
      {elsewhere.length > 0 && (
        <section className="space-y-1" aria-label={t('drawerBody.items')}>
          <h3 className="font-semibold">{t('drawerBody.acrossItems')}</h3>
          {elsewhere.map((entry) => (
            <div key={entry.portfolioItem} className="flex items-center gap-2 text-sm">
              <Link
                className="text-primary underline-offset-4 hover:underline"
                to={`/portfolio/${entry.portfolioItem}/verifications/requirements/${requirement.id}`}
              >
                {entry.itemName}
              </Link>
              <RequirementStatusBadge status={entry.status} />
            </div>
          ))}
        </section>
      )}
      {/* The requirement of a set is the same for everyone, so it has none. */}
      {requirement.portfolioItem !== null && (
        <ExternalReferences
          subject={{ requirement: requirement.id }}
          canEdit={isOwn && canWrite}
        />
      )}
      <RequirementOptOuts requirement={requirement} item={item} canWrite={canWrite} />
      <RequirementControls
        requirement={requirement}
        item={item}
        canWrite={canWrite && !requirement.closedAt}
        onOpenControl={onOpenControl}
      />
      <EvidenceSection
        subject={{ requirement: requirement.id }}
        portfolioItemId={item.id}
        canWrite={canWrite && !requirement.closedAt}
        canApprove={level === 'approve'}
        hint={requirement.status ? EVIDENCE_HINTS[requirement.status] : undefined}
      />
      {/* The API keeps no Activity list for a framework's requirement. */}
      {requirement.portfolioItem !== null && (
        <ActivityList subject={{ requirement: requirement.id }} canComment={canWrite} onDraftChange={onDraftChange} />
      )}
    </>
  )
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="whitespace-pre-wrap">{children}</dd>
    </>
  )
}

/** A closing or unlinking that waits, or an opt-out nobody has decided. */
function RequirementWaiting({
  requirement,
  item,
}: {
  requirement: Requirement
  item: PortfolioItem
}) {
  const waitingChange = useWaitingRequirementChange(item.id, requirement.id)
  const waitingOptOut = requirement.optOuts.some((optOut) => optOut.state === 'proposed')
  if (!waitingChange && !waitingOptOut) return null
  return <WaitingApprovals item={item} includeChildren={false} />
}

type OpenAction = 'edit' | 'close' | 'delete' | null

function RequirementActions({
  requirement,
  onDeleted,
}: {
  requirement: Requirement
  onDeleted: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [action, setAction] = useState<OpenAction>(null)
  const close = useCloseRequirement(requirement.id)
  const reopen = useReopenRequirement(requirement.id)
  const remove = useDeleteRequirement()
  const done = () => setAction(null)

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAction('edit')}>
        {t('common:edit')}
      </Button>
      {requirement.closedAt ? (
        <Button
          size="sm"
          variant="outline"
          disabled={reopen.isPending}
          onClick={() =>
            reopen.mutate(undefined, {
              onSuccess: () => toast.success(t('requirementActions.reopened', { code: requirement.code })),
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          {t('requirementActions.reopen')}
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAction('close')}>
          {t('requirementActions.closeRequirement')}
        </Button>
      )}
      {requirement.source === 'written' && (
        <Button size="sm" variant="ghost" onClick={() => setAction('delete')}>
          {t('common:delete')}
        </Button>
      )}
      {action === 'edit' && (
        <RequirementFormDialog
          portfolioItemId={requirement.portfolioItem as number}
          requirement={requirement}
          onClose={done}
        />
      )}
      {action === 'close' && (
        <ReasonDialog
          title={t('requirementActions.close', { code: requirement.code })}
          description={t('requirementActions.aClosedRequirementLeavesTheCounts')}
          submitLabel={t('requirementActions.closeRequirement')}
          isPending={close.isPending}
          error={close.error}
          onSubmit={(reason) =>
            close.mutate(reason, {
              onSuccess: (response) => {
                announceChange(response, t('requirementActions.closed', { code: requirement.code }))
                done()
              },
            })
          }
          onClose={done}
        />
      )}
      {action === 'delete' && (
        <ConfirmDialog
          title={t('requirementActions.delete', { code: requirement.code })}
          description={t('requirementActions.thisRemovesTheRequirementAndIts')}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(requirement.id, {
              onSuccess: () => {
                toast.success(t('requirementActions.deleted', { code: requirement.code }))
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

/** The item says an inherited requirement does not apply to it, or takes that back. */
function RequirementOptOuts({
  requirement,
  item,
  canWrite,
}: {
  requirement: Requirement
  item: PortfolioItem
  canWrite: boolean
}) {
  const { t } = useTranslation('verifications')
  const [asking, setAsking] = useState(false)
  const request = useRequestOptOut()
  const end = useEndOptOut()
  const canAsk =
    canWrite &&
    !requirement.closedAt &&
    requirement.source !== 'threat' &&
    requirement.portfolioItem !== item.id &&
    requirement.optOuts.length === 0

  return (
    <>
      {requirement.optOuts.map((optOut) => (
        <div key={optOut.id} className="space-y-1 rounded-md border p-3 text-sm">
          <p className="font-medium">
            {optOut.state === 'approved'
              ? t('requirementOptOuts.notApplicableOptedOut', { itemName: optOut.itemName })
              : t('requirementOptOuts.optingOutWaitsForApproval', { itemName: optOut.itemName })}
          </p>
          <p>{optOut.reason}</p>
          <p className="text-muted-foreground">
            {t('requirementOptOuts.askedBy', {
              person: personName(optOut.submittedBy),
              date: formatDate(optOut.submittedAt),
            })}
            {optOut.state === 'approved' &&
              ` · ${t('requirementOptOuts.approvedBy', {
                person: personName(optOut.decidedBy),
                date: formatDate(optOut.decidedAt),
              })}`}
          </p>
          {canWrite && optOut.state === 'approved' && optOut.portfolioItem === item.id && (
            <Button
              size="sm"
              variant="outline"
              disabled={end.isPending}
              onClick={() =>
                end.mutate(optOut.id, {
                  onSuccess: () => toast.success(t('requirementOptOuts.optedBackIn')),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              {t('requirementOptOuts.optBackIn')}
            </Button>
          )}
        </div>
      ))}
      {canAsk && (
        <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
          {t('requirementOptOuts.notApplicableOn', { name: item.name })}
        </Button>
      )}
      {asking && (
        <ReasonDialog
          title={t('requirementOptOuts.optOutOf', { code: requirement.code })}
          description={t('requirementOptOuts.marksItNotApplicableForAnd', { name: item.name })}
          submitLabel={t('requirementOptOuts.askForApproval')}
          isPending={request.isPending}
          error={request.error}
          onSubmit={(reason) =>
            request.mutate(
              { portfolioItem: item.id, requirement: requirement.id, reason },
              {
                onSuccess: () => {
                  toast.info(t('requirementOptOuts.waitingForApprovalNothingChanges'))
                  setAsking(false)
                },
              }
            )
          }
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}
