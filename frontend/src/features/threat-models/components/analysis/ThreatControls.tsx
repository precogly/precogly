import { useState } from 'react'
import { MapPin, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ControlStatusBadge } from '@/components/shared/StatusBadges'
import { NumberBadge } from '@/features/dfd-editor/components/threat-analysis/NumberBadge'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useControl } from '@/features/verifications/api/controls'
import { ControlDrawer } from '@/features/verifications/components/controls/ControlDrawer'
import { ControlEvidenceStep } from '@/features/verifications/components/controls/ControlEvidenceStep'
import { ControlStatusSelect } from '@/features/verifications/components/controls/ControlStatusSelect'
import { showsVerification } from '@/features/verifications/components/controls/evidence-step'
import { EditControlDialog } from '@/features/verifications/components/controls/EditControlDialog'
import { errorMessage } from '@/lib/error-message'
import { useThreatModel } from '../../api/threat-models'
import { useControlRemoval, useRemoveControl, useUpdateControlLink } from '../../api/threats'
import type { TargetRef, Threat, ThreatControlLink } from '../../types/threat'
import { ControlVerification } from './ControlLists'
import { TargetChecklist } from './TargetChecklist'
import { isStopped } from './controls-for-threat'

/** The controls of one threat. `AddControlButton` goes in the header above. */
export function ThreatControls({ threat, canEdit }: { threat: Threat; canEdit: boolean }) {
  const [shown, setShown] = useState<number | null>(null)
  const [showDeleted, setShowDeleted] = useState(false)
  const { data: threatModel } = useThreatModel(String(threat.threatModel))
  const inUse = threat.controls.filter(({ control }) => !isStopped(control.status))
  const deleted = threat.controls.filter(({ control }) => isStopped(control.status))

  const card = (link: ThreatControlLink) => (
    <ControlCard
      key={link.id}
      link={link}
      threat={threat}
      itemId={threatModel?.portfolioItem}
      canEdit={canEdit}
      onOpen={() => setShown(link.control.id)}
    />
  )

  return (
    <div className="space-y-2">
      {inUse.length === 0 && <p className="text-sm text-muted-foreground">No controls yet.</p>}
      {inUse.map(card)}
      {deleted.length > 0 && (
        <button
          type="button"
          className="text-xs text-muted-foreground hover:underline"
          onClick={() => setShowDeleted(!showDeleted)}
        >
          {showDeleted ? 'Hide' : 'Show'} {deleted.length} deleted
        </button>
      )}
      {showDeleted && deleted.map(card)}
      {shown !== null && (
        <ControlDrawer
          controlId={shown}
          viewedFromItemId={threatModel?.portfolioItem}
          onClose={() => setShown(null)}
        />
      )}
    </div>
  )
}

function ControlCard({
  link,
  threat,
  itemId,
  canEdit,
  onOpen,
}: {
  link: ThreatControlLink
  threat: Threat
  itemId: number | undefined
  canEdit: boolean
  onOpen: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const removal = useControlRemoval()
  const remove = useRemoveControl()
  const { control } = link
  // Nothing for a person without access to the control's details.
  const { data: details } = useControl(control.id)
  // An inherited control is changed on the item it belongs to.
  const canChange = canEdit && control.portfolioItem === itemId && details?.canEdit === true

  const scope = [
    itemId !== undefined && control.portfolioItem !== itemId && `from ${control.itemName}`,
    link.targets.length > 0 && `only on ${link.targets.map(({ name }) => name).join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ')

  const removeNow = (deleteControl: boolean) =>
    remove.mutateAsync({ id: link.id, deleteControl }).then(({ controlDeleted, staysBecause }) =>
      toast.success(
        controlDeleted
          ? `${control.displayNumber} deleted`
          : `${control.displayNumber} removed from ${threat.displayNumber}. ${staysBecause}`
      )
    )

  /** A control nothing else needs goes away for good, so that is asked first. */
  const startRemoving = async () => {
    try {
      const { staysBecause } = await removal.mutateAsync(link.id)
      if (staysBecause) await removeNow(false)
      else setConfirming(true)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <article className="space-y-2 rounded-md border p-2 text-sm" data-control-number={control.displayNumber}>
      <button type="button" className="flex w-full items-start gap-2 text-left" onClick={onOpen}>
        <NumberBadge number={control.displayNumber} />
        <span className="min-w-0 flex-1 font-medium hover:underline">{control.name}</span>
      </button>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
        <dt className="text-xs text-muted-foreground">Implementation status</dt>
        <dd>
          {canChange && !details.waitingChange ? (
            <ControlStatusSelect control={control} />
          ) : (
            <ControlStatusBadge status={control.status} />
          )}
        </dd>
        {showsVerification(control, details?.awaitingReview ?? 0) && (
          <>
            <dt className="text-xs text-muted-foreground">Verification</dt>
            <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <ControlVerification control={control} />
              {details && (
                <ControlEvidenceStep
                  control={details}
                  viewedFromItemId={itemId}
                  onReview={onOpen}
                />
              )}
            </dd>
          </>
        )}
      </dl>
      {scope && <p className="text-xs text-muted-foreground">{scope}</p>}
      {canEdit && (
        <div className="flex flex-wrap">
          {canChange && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => setEditing(true)}
            >
              <Pencil className="mr-1 h-3.5 w-3.5" />
              Edit
            </Button>
          )}
          {threat.targets.length > 1 && (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setPlacing(true)}>
              <MapPin className="mr-1 h-3.5 w-3.5" />
              Where it applies
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={removal.isPending || remove.isPending}
            onClick={startRemoving}
          >
            <X className="mr-1 h-3.5 w-3.5" />
            Remove
          </Button>
        </div>
      )}
      {editing && details && (
        <EditControlDialog
          control={details}
          openedFromThreat={threat.id}
          onClose={() => setEditing(false)}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={`Delete ${control.displayNumber}?`}
          description={`Nothing else uses "${control.name}", so its status, owner and notes are deleted too.`}
          confirmLabel="Delete"
          isPending={remove.isPending}
          error={remove.error}
          // The dialog shows an error.
          onConfirm={() => removeNow(true).catch(() => {})}
          onClose={() => {
            remove.reset()
            setConfirming(false)
          }}
        />
      )}
      {placing && <ControlPlaceDialog link={link} threat={threat} onClose={() => setPlacing(false)} />}
    </article>
  )
}

function ControlPlaceDialog({
  link,
  threat,
  onClose,
}: {
  link: ThreatControlLink
  threat: Threat
  onClose: () => void
}) {
  // No places stored means all of the threat's.
  const [targets, setTargets] = useState<TargetRef[]>(
    link.targets.length > 0 ? link.targets : threat.targets
  )
  const updateLink = useUpdateControlLink()

  return (
    <FormDialog
      title={`${link.control.displayNumber} on ${threat.displayNumber}`}
      submitLabel="Save"
      isPending={updateLink.isPending}
      canSubmit={targets.length > 0}
      error={updateLink.error}
      onSubmit={() =>
        updateLink.mutate(
          {
            id: link.id,
            targets: targets.map(({ type, id }) => ({ type, id })),
          },
          { onSuccess: onClose }
        )
      }
      onClose={onClose}
    >
      <TargetChecklist places={threat.targets} picked={targets} onChange={setTargets} />
    </FormDialog>
  )
}
