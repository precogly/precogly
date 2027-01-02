import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, X } from 'lucide-react'
import { toast } from 'sonner'
import { CardIconButton, DetailsButton } from '@/components/shared/CardButtons'
import { ControlStatusBadge } from '@/components/shared/StatusBadges'
import { NumberBadge } from '@/features/dfd-editor/components/threat-analysis/NumberBadge'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useControl } from '@/features/verifications/api/controls'
import { ControlDrawer } from '@/features/verifications/components/controls/ControlDrawer'
import { ControlEvidenceStep } from '@/features/verifications/components/controls/ControlEvidenceStep'
import { ControlStatusSelect } from '@/features/verifications/components/controls/ControlStatusSelect'
import { showsVerification } from '@/features/verifications/components/controls/evidence-step'
import { errorMessage } from '@/lib/error-message'
import { useThreatModel } from '../../api/threat-models'
import { useRemoveControl, useUpdateControlLink } from '../../api/threats'
import type { TargetRef, Threat, ThreatControlLink } from '../../types/threat'
import { ControlVerification } from './ControlLists'
import { TargetChecklist } from './TargetChecklist'
import { isStopped } from './controls-for-threat'

/** The controls of one threat. `AddControlButton` goes in the header above. */
export function ThreatControls({ threat, canEdit }: { threat: Threat; canEdit: boolean }) {
  const { t } = useTranslation('threat-models')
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
      {inUse.length === 0 && <p className="text-sm text-muted-foreground">{t('threatControls.noControlsYet')}</p>}
      {inUse.map(card)}
      {deleted.length > 0 && (
        <button
          type="button"
          className="text-xs text-muted-foreground hover:underline"
          onClick={() => setShowDeleted(!showDeleted)}
        >
          {showDeleted
            ? t('threatControls.hideDeleted', { count: deleted.length })
            : t('threatControls.showDeleted', { count: deleted.length })}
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
  const { t } = useTranslation(['threat-models', 'common'])
  const [placing, setPlacing] = useState(false)
  const remove = useRemoveControl()
  const { control } = link
  // Nothing for a person without access to the control's details.
  const { data: details } = useControl(control.id)
  // An inherited control is changed on the item it belongs to.
  const canChange = canEdit && control.portfolioItem === itemId && details?.canEdit === true

  const scope = [
    itemId !== undefined && control.portfolioItem !== itemId && t('controlCard.from', { itemName: control.itemName }),
    link.targets.length > 0 && t('controlCard.onlyOn', { map: link.targets.map(({ name }) => name).join(', ') }),
  ]
    .filter(Boolean)
    .join(' · ')

  /** Only off this threat. Deleting the control is in its details. */
  const removeNow = async () => {
    try {
      // Not `mutate` with callbacks: the card is gone before those would run.
      const { staysBecause } = await remove.mutateAsync(link.id)
      toast.success(
        t('controlCard.removedFrom', { control: control.displayNumber, threat: threat.displayNumber, staysBecause })
      )
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <article className="space-y-1.5 rounded-md border p-2 text-sm" data-control-number={control.displayNumber}>
      <div className="flex items-start gap-2">
        <NumberBadge number={control.displayNumber} />
        <span className="min-w-0 flex-1 font-medium">{control.name}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {canChange && !details.waitingChange ? (
          <ControlStatusSelect control={control} />
        ) : (
          <ControlStatusBadge status={control.status} />
        )}
        {showsVerification(control, details?.awaitingReview ?? 0) && (
          <>
            <ControlVerification control={control} />
            {details && (
              <ControlEvidenceStep control={details} viewedFromItemId={itemId} onReview={onOpen} />
            )}
          </>
        )}
        <span className="ml-auto flex items-center">
          <DetailsButton onClick={onOpen} />
          {canEdit && threat.targets.length > 1 && (
            <CardIconButton label={t('controlCard.whereItApplies')} onClick={() => setPlacing(true)}>
              <MapPin />
            </CardIconButton>
          )}
          {canEdit && (
            <CardIconButton label={t('common:remove')} disabled={remove.isPending} onClick={removeNow}>
              <X />
            </CardIconButton>
          )}
        </span>
      </div>
      {scope && <p className="text-xs text-muted-foreground">{scope}</p>}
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
  const { t } = useTranslation(['threat-models', 'common'])
  // No places stored means all of the threat's.
  const [targets, setTargets] = useState<TargetRef[]>(
    link.targets.length > 0 ? link.targets : threat.targets
  )
  const updateLink = useUpdateControlLink()

  return (
    <FormDialog
      values={targets}
      title={t('controlPlaceDialog.on', { control: link.control.displayNumber, threat: threat.displayNumber })}
      submitLabel={t('common:save')}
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
