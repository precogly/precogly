import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { VerificationBadge } from '@/components/shared/StatusBadges'
import { ListState } from '@/features/organization/components/ListState'
import { useDiscardPrompt } from '@/features/organization/components/use-discard-prompt'
import { usePortfolioItem } from '@/features/portfolio/api/portfolio'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { ApiError } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { useControl } from '../../api/controls'
import { CHANGE_LABELS, type Control } from '../../types/control'
import { ControlActions } from './ControlActions'
import { ControlFacts } from './ControlFacts'
import { ControlOptOut } from './ControlOptOut'
import { ControlProof } from './ControlProof'
import { ControlRequirements } from './ControlRequirements'

export function ControlDrawer({
  controlId,
  viewedFromItemId,
  onClose,
}: {
  controlId: number
  /** The item whose list this is. An inherited control is read-only there. */
  viewedFromItemId?: number
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const { data: control, error } = useControl(controlId, viewedFromItemId)
  const [hasDraft, setHasDraft] = useState(false)
  const { requestClose, prompt } = useDiscardPrompt(hasDraft, onClose)

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <DialogContent className="block space-y-5 sm:max-w-3xl">
        {control ? (
          <DrawerBody
            control={control}
            viewedFromItemId={viewedFromItemId}
            onDraftChange={setHasDraft}
            onClose={onClose}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('common:control')}</DialogTitle>
              <DialogDescription className="sr-only">{t('controlDrawer.oneControl')}</DialogDescription>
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
  control,
  viewedFromItemId,
  onDraftChange,
  onClose,
}: {
  control: Control
  viewedFromItemId?: number
  onDraftChange: (hasDraft: boolean) => void
  onClose: () => void
}) {
  const { t } = useTranslation('verifications')
  const elsewhere = viewedFromItemId !== undefined && viewedFromItemId !== control.portfolioItem
  const { data: viewedItem } = usePortfolioItem(elsewhere ? viewedFromItemId : undefined)
  const { data: owningItem } = usePortfolioItem(control.portfolioItem)
  const inherited = viewedItem?.path?.some((above) => above.id === control.portfolioItem) ?? false
  // Until the viewed item has loaded it may turn out to inherit the control.
  const readOnly = inherited || (elsewhere && !viewedItem)
  const level = owningItem?.myLevels?.verifications
  const canWrite = !readOnly && (level === 'write' || level === 'approve')
  // An inherited control can satisfy a requirement of the item it is viewed from.
  const requirementsItem = inherited ? viewedItem : owningItem
  const requirementsLevel = requirementsItem?.myLevels?.verifications

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {control.displayNumber} {control.name}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('drawerBody.controlOn', { itemName: control.itemName })}
        </DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <VerificationBadge verification={control.verification} />
          {control.evidenceFrom && (
            <span className="text-sm text-muted-foreground">
              {t('drawerBody.evidenceFrom', { date: formatDate(control.evidenceFrom) })}
            </span>
          )}
          {control.awaitingReview > 0 && control.canSeeProof && (
            <Badge variant="secondary">{t('drawerBody.evidenceAwaitingReview')}</Badge>
          )}
          {!readOnly && control.canEdit && (
            <ControlActions control={control} canDelete={canWrite} onDeleted={onClose} />
          )}
          <CopyLinkButton path={`/controls/${control.displayNumber}`} />
        </div>
      </DialogHeader>
      {control.waitingChange && (
        <p className="rounded-md bg-muted p-3 text-sm">
          {t('drawerBody.waitingForApproval', { change: CHANGE_LABELS[control.waitingChange.change] })}
        </p>
      )}
      {inherited && viewedItem && <ControlOptOut control={control} item={viewedItem} />}
      {inherited && owningItem && level !== 'invisible' && (
        <Link
          className="text-sm text-primary underline-offset-4 hover:underline"
          to={`/portfolio/${owningItem.id}/verifications/controls/${control.id}`}
        >
          {t('drawerBody.openOn', { itemName: control.itemName })}
        </Link>
      )}
      <ControlFacts control={control} />
      <ExternalReferences
        subject={{ control: control.id }}
        canEdit={!readOnly && control.canEdit}
      />
      <ControlRequirements
        control={control}
        itemId={requirementsItem?.id ?? control.portfolioItem}
        canWrite={requirementsLevel === 'write' || requirementsLevel === 'approve'}
      />
      <ControlProof
        onDraftChange={onDraftChange}
        control={control}
        canWrite={canWrite}
        canApprove={!readOnly && level === 'approve'}
      />
    </>
  )
}
