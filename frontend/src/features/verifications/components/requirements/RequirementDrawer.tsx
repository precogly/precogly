import { useState } from 'react'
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
  'no-control': 'To meet this requirement, add a control and give it evidence.',
  'not-checked': 'To meet this requirement, add evidence to its controls.',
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
  const { data: requirement, error } = useRequirement(requirementId, item.id)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-0 right-0 left-auto block h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 space-y-5 overflow-y-auto rounded-none sm:max-w-2xl">
        {requirement ? (
          <DrawerBody
            requirement={requirement}
            item={item}
            acrossItems={acrossItems}
            onOpenControl={onOpenControl}
            onClose={onClose}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Requirement</DialogTitle>
              <DialogDescription className="sr-only">One requirement</DialogDescription>
            </DialogHeader>
            {error instanceof ApiError && error.status === 404 ? (
              <NotFoundNotice />
            ) : (
              <ListState error={error} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function DrawerBody({
  requirement,
  item,
  acrossItems,
  onOpenControl,
  onClose,
}: {
  requirement: Requirement
  item: PortfolioItem
  acrossItems: RequirementItemStatus[]
  onOpenControl: (controlId: number) => void
  onClose: () => void
}) {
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
        <DialogDescription className="sr-only">Requirement on {item.name}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          {requirement.status && <RequirementStatusBadge status={requirement.status} />}
          {requirement.closedAt && <span className="text-sm text-muted-foreground">Closed</span>}
          {isOwn && canWrite && <RequirementActions requirement={requirement} onDeleted={onClose} />}
          <CopyLinkButton path={`/items/${item.id}/requirements/${requirement.id}`} />
        </div>
      </DialogHeader>
      <RequirementWaiting requirement={requirement} item={item} />
      <dl className="grid grid-cols-[10rem_1fr] gap-x-3 gap-y-1 text-sm">
        <Fact term="Source">
          {requirement.source === 'framework' && requirement.frameworkName}
          {requirement.source === 'written' && 'Written'}
          {requirement.source === 'threat' && `Threat ${requirement.sourceLabel}`}
          {requirement.source === 'test' && `Test ${requirement.sourceLabel}`}
          {requirement.sourceDeletedAt && ` (deleted ${formatDate(requirement.sourceDeletedAt)})`}
          {owningItem && ` · inherited from ${owningItem.name}`}
          {frameworkItem && ` · inherited from ${frameworkItem.name}`}
        </Fact>
        <Fact term="Item">{item.name}</Fact>
        {requirement.priority && <Fact term="Priority">{PRIORITY_LABELS[requirement.priority]}</Fact>}
        {ownerLabel(requirement) && <Fact term="Owner">{ownerLabel(requirement)}</Fact>}
        {requirement.description && <Fact term="Description">{requirement.description}</Fact>}
        {requirement.rationale && <Fact term="Rationale">{requirement.rationale}</Fact>}
        {requirement.acceptanceCriteria.length > 0 && (
          <Fact term="Acceptance criteria">
            <ul className="list-disc pl-4">
              {requirement.acceptanceCriteria.map((criterion, position) => (
                <li key={position}>{criterion.description}</li>
              ))}
            </ul>
          </Fact>
        )}
        {requirement.threats.length > 0 && (
          <Fact term="Addresses">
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
          <Fact term="Closed">
            {formatDate(requirement.closedAt)}: {requirement.closedReason}
          </Fact>
        )}
      </dl>
      {owningItem && level !== 'invisible' && (
        <Link
          className="block text-sm text-primary underline-offset-4 hover:underline"
          to={`/portfolio/${owningItem.id}/verifications/requirements/${requirement.id}`}
        >
          Open on {owningItem.name}
        </Link>
      )}
      {elsewhere.length > 0 && (
        <section className="space-y-1" aria-label="Items">
          <h3 className="font-semibold">Across items</h3>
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
        <ActivityList subject={{ requirement: requirement.id }} canComment={canWrite} />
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
  const [action, setAction] = useState<OpenAction>(null)
  const close = useCloseRequirement(requirement.id)
  const reopen = useReopenRequirement(requirement.id)
  const remove = useDeleteRequirement()
  const done = () => setAction(null)

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAction('edit')}>
        Edit
      </Button>
      {requirement.closedAt ? (
        <Button
          size="sm"
          variant="outline"
          disabled={reopen.isPending}
          onClick={() =>
            reopen.mutate(undefined, {
              onSuccess: () => toast.success(`${requirement.code} reopened`),
              onError: (error) => toast.error(errorMessage(error)),
            })
          }
        >
          Reopen
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAction('close')}>
          Close requirement
        </Button>
      )}
      {requirement.source === 'written' && (
        <Button size="sm" variant="ghost" onClick={() => setAction('delete')}>
          Delete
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
          title={`Close ${requirement.code}`}
          description="A closed requirement leaves the counts. Closing a Failing one needs approval."
          submitLabel="Close requirement"
          isPending={close.isPending}
          error={close.error}
          onSubmit={(reason) =>
            close.mutate(reason, {
              onSuccess: (response) => {
                announceChange(response, `${requirement.code} closed`)
                done()
              },
            })
          }
          onClose={done}
        />
      )}
      {action === 'delete' && (
        <ConfirmDialog
          title={`Delete ${requirement.code}`}
          description="This removes the requirement and its links to controls."
          confirmLabel="Delete"
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(requirement.id, {
              onSuccess: () => {
                toast.success(`${requirement.code} deleted`)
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
              ? `Not applicable: ${optOut.itemName} opted out`
              : `Opting ${optOut.itemName} out waits for approval`}
          </p>
          <p>{optOut.reason}</p>
          <p className="text-muted-foreground">
            Asked by {personName(optOut.submittedBy)}, {formatDate(optOut.submittedAt)}
            {optOut.state === 'approved' &&
              ` · approved by ${personName(optOut.decidedBy)}, ${formatDate(optOut.decidedAt)}`}
          </p>
          {canWrite && optOut.state === 'approved' && optOut.portfolioItem === item.id && (
            <Button
              size="sm"
              variant="outline"
              disabled={end.isPending}
              onClick={() =>
                end.mutate(optOut.id, {
                  onSuccess: () => toast.success('Opted back in'),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              Opt back in
            </Button>
          )}
        </div>
      ))}
      {canAsk && (
        <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
          Not applicable on {item.name}
        </Button>
      )}
      {asking && (
        <ReasonDialog
          title={`Opt out of ${requirement.code}`}
          description={`Marks it Not applicable for ${item.name} and the items below. A second person approves this.`}
          submitLabel="Ask for approval"
          isPending={request.isPending}
          error={request.error}
          onSubmit={(reason) =>
            request.mutate(
              { portfolioItem: item.id, requirement: requirement.id, reason },
              {
                onSuccess: () => {
                  toast.info('Waiting for approval. Nothing changes until someone approves it.')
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
