import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { requirementText } from '@/features/compliance/lib/requirement-text'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { errorMessage } from '@/lib/error-message'
import { announceChange } from '../../api/approvals'
import { useLinkRequirements, useRequirements, useUnlinkControl } from '../../api/requirements'
import type { Control, SatisfiedRequirement } from '../../types/control'
import { CheckList } from '../evidence/CheckList'
import { requirementLabel } from '../format'
import { ReasonDialog } from './ReasonDialog'

/** The requirements a control satisfies: the same links as RequirementControls,
 * seen from the other side. */
export function ControlRequirements({
  control,
  itemId,
  canWrite,
}: {
  control: Control
  /** The item the links are made on: they count from there down. */
  itemId: number
  canWrite: boolean
}) {
  const { t } = useTranslation('verifications')
  const [adding, setAdding] = useState(false)

  return (
    <section className="space-y-2" aria-label={t('controlRequirements.requirements')}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t('controlRequirements.requirementsItSatisfies')}</h3>
        {canWrite && control.status !== 'rejected' && control.status !== 'decommissioned' && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            {t('controlRequirements.addRequirements')}
          </Button>
        )}
      </div>
      {control.satisfies.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('controlRequirements.noRequirementYet')}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {control.satisfies.map((requirement) => (
            <li key={requirement.id} className="flex items-center gap-2 p-2 text-sm">
              <Link
                className="text-primary underline-offset-4 hover:underline"
                to={`/portfolio/${itemId}/verifications/requirements/${requirement.id}`}
              >
                {requirementLabel(requirement)} {requirementText(requirement)}
              </Link>
              {canWrite && (
                <RemoveRequirement control={control} requirement={requirement} itemId={itemId} />
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddRequirementsDialog control={control} itemId={itemId} onClose={() => setAdding(false)} />
      )}
    </section>
  )
}

/** Only for a link made on this item. One made above or below is taken off there. */
function RemoveRequirement({
  control,
  requirement,
  itemId,
}: {
  control: Control
  requirement: SatisfiedRequirement
  itemId: number
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [asking, setAsking] = useState(false)
  const { data: requirements = [] } = useRequirements(itemId)
  const unlink = useUnlinkControl(requirement.id, itemId)
  const madeHere = requirements
    .find((candidate) => candidate.id === requirement.id && !candidate.closedAt)
    ?.controls.some((linked) => linked.id === control.id && linked.linkedOnItem === itemId)
  if (!madeHere) return null

  const remove = (reason?: string) =>
    unlink.mutate(
      { control: control.id, reason },
      {
        onSuccess: (response) => {
          announceChange(response, t('removeRequirement.removed', { code: requirement.code }))
          setAsking(false)
        },
        onError: (error) => {
          if (reason === undefined) toast.error(errorMessage(error))
        },
      }
    )

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="ml-auto"
        aria-label={t('removeRequirement.remove', { code: requirement.code })}
        disabled={unlink.isPending}
        onClick={() => (control.verification === 'failing' ? setAsking(true) : remove())}
      >
        {t('common:remove')}
      </Button>
      {asking && (
        <ReasonDialog
          title={t('removeRequirement.remove', { code: requirement.code })}
          description={t('removeRequirement.thisControlIsFailingSoA')}
          submitLabel={t('removeRequirement.askForApproval')}
          isPending={unlink.isPending}
          error={unlink.error}
          onSubmit={remove}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  )
}

function AddRequirementsDialog({
  control,
  itemId,
  onClose,
}: {
  control: Control
  itemId: number
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [selected, setSelected] = useState<number[]>([])
  const requirements = useRequirements(itemId)
  const link = useLinkRequirements(control.id, itemId)
  const satisfied = new Set(control.satisfies.map((requirement) => requirement.id))
  // A requirement with no status only groups others.
  const available = (requirements.data ?? []).filter(
    (requirement) =>
      !satisfied.has(requirement.id) && !requirement.closedAt && requirement.status !== null
  )

  return (
    <FormDialog
      values={selected}
      title={t('addRequirementsDialog.addRequirementsTo', { displayNumber: control.displayNumber })}
      description={
        requirements.data && available.length === 0
          ? t('addRequirementsDialog.thisItemHasNoOtherRequirements')
          : undefined
      }
      submitLabel={t('common:add')}
      isPending={link.isPending}
      canSubmit={selected.length > 0}
      error={link.error ?? requirements.error}
      className="sm:max-w-2xl"
      onSubmit={() =>
        link.mutate(selected, {
          onSuccess: () => {
            toast.success(t('addRequirementsDialog.requirementsAdded', { count: selected.length }))
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <CheckList
        legend={t('addRequirementsDialog.requirements')}
        choices={available.map((requirement) => ({
          id: requirement.id,
          label: `${requirementLabel({
            code: requirement.code,
            framework: requirement.frameworkName,
          })} ${requirementText(requirement)}`,
        }))}
        selected={selected}
        onChange={setSelected}
      />
    </FormDialog>
  )
}
