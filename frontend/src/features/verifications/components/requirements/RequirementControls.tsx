import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { VerificationBadge } from '@/components/shared/StatusBadges'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/features/organization/components/FormDialog'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { errorMessage } from '@/lib/error-message'
import { CONTROL_STATUS_LABELS, VERIFICATION_LABELS } from '@/types/verification'
import { announceChange } from '../../api/approvals'
import { useControls, useCreateControl } from '../../api/controls'
import {
  useCountermeasureMappings,
  useLinkControls,
  useUnlinkControl,
} from '../../api/requirements'
import type { Requirement, RequirementControl } from '../../types/requirement'
import { CheckList } from '../evidence/CheckList'
import { personName } from '../format'
import { ReasonDialog } from '../controls/ReasonDialog'
import { suggestions } from './suggestions'

export function RequirementControls({
  requirement,
  item,
  canWrite,
  onOpenControl,
}: {
  requirement: Requirement
  item: PortfolioItem
  /** Changing them is allowed: Write here, on an open requirement. */
  canWrite: boolean
  onOpenControl: (controlId: number) => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [linking, setLinking] = useState(false)
  const [unlinking, setUnlinking] = useState<RequirementControl | null>(null)
  const unlink = useUnlinkControl(requirement.id, item.id)
  const link = useLinkControls(requirement.id, item.id)

  const unlinkNow = (control: RequirementControl, reason?: string) =>
    unlink.mutate(
      { control: control.id, reason },
      {
        onSuccess: (response) => {
          announceChange(response, t('requirementControls.removed', { displayNumber: control.displayNumber }))
          setUnlinking(null)
        },
        onError: (error) => {
          if (reason === undefined) toast.error(errorMessage(error))
        },
      }
    )

  return (
    <section className="space-y-2" aria-label={t('common:controls')}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{t('requirementControls.controlsThatSatisfyIt')}</h3>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
            {t('requirementControls.addControls')}
          </Button>
        )}
      </div>
      {requirement.controls.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('requirementControls.noControlYet')}</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {requirement.controls.map((control) => (
            <li key={control.link} className="flex flex-wrap items-center gap-2 p-2 text-sm">
              <button
                type="button"
                className="text-left text-primary underline-offset-4 hover:underline"
                onClick={() => onOpenControl(control.id)}
              >
                {control.displayNumber} {control.name}
              </button>
              <VerificationBadge verification={control.verification} />
              <span className="text-muted-foreground">
                {[
                  control.ownedByItem !== item.id && t('requirementControls.inherited'),
                  control.fromThreat && t('requirementControls.followsTheThreat'),
                  !control.counts && t('requirementControls.doesntCountHere'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {canWrite && control.linkedOnItem === item.id && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto"
                  disabled={unlink.isPending}
                  onClick={() =>
                    control.verification === 'failing' ? setUnlinking(control) : unlinkNow(control)
                  }
                >
                  {t('common:remove')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {requirement.removedControls.map((removed) => (
        <p key={removed.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {removed.removedBy
              ? t('requirementControls.removedHereBy', {
                  number: removed.displayNumber,
                  name: removed.name,
                  person: personName(removed.removedBy),
                })
              : t('requirementControls.removedHere', {
                  number: removed.displayNumber,
                  name: removed.name,
                })}
          </span>
          {canWrite && requirement.portfolioItem === item.id && (
            <Button
              size="sm"
              variant="outline"
              disabled={link.isPending}
              onClick={() =>
                link.mutate([removed.id], {
                  onSuccess: () => toast.success(t('requirementControls.addedBack', { displayNumber: removed.displayNumber })),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              {t('requirementControls.addBack')}
            </Button>
          )}
        </p>
      ))}
      {canWrite && <SuggestedControls requirement={requirement} item={item} />}
      {linking && (
        <LinkControlsDialog
          requirement={requirement}
          item={item}
          onClose={() => setLinking(false)}
        />
      )}
      {unlinking && (
        <ReasonDialog
          title={t('requirementControls.remove', { displayNumber: unlinking.displayNumber })}
          description={t('requirementControls.thisControlIsFailingSoA')}
          submitLabel={t('requirementControls.askForApproval')}
          isPending={unlink.isPending}
          error={unlink.error}
          onSubmit={(reason) => unlinkNow(unlinking, reason)}
          onClose={() => setUnlinking(null)}
        />
      )}
    </section>
  )
}

/** What the library maps to this requirement and is not linked yet. */
function SuggestedControls({
  requirement,
  item,
}: {
  requirement: Requirement
  item: PortfolioItem
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const { data: mappings = [] } = useCountermeasureMappings(requirement.id)
  const { data: controls } = useControls(item.id, false)
  const link = useLinkControls(requirement.id, item.id)
  const create = useCreateControl()
  if (!controls) return null
  const { existing, fromLibrary } = suggestions(mappings, controls, requirement, item)
  if (existing.length === 0 && fromLibrary.length === 0) return null
  const showError = (error: unknown) => toast.error(errorMessage(error))

  return (
    <div className="space-y-1 rounded-md bg-muted p-2 text-sm">
      <p className="font-medium">{t('suggestedControls.suggestedByTheLibrary')}</p>
      {existing.map((control) => (
        <div key={control.id} className="flex items-center justify-between gap-2">
          <span>
            {control.displayNumber} {control.name}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={link.isPending}
            onClick={() =>
              link.mutate([control.id], {
                onSuccess: () => toast.success(t('suggestedControls.added', { displayNumber: control.displayNumber })),
                onError: showError,
              })
            }
          >
            {t('common:add')}
          </Button>
        </div>
      ))}
      {fromLibrary.map((mapping) => (
        <div key={mapping.id} className="flex items-center justify-between gap-2">
          <span>{mapping.countermeasureName}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={create.isPending}
            onClick={() =>
              create.mutate(
                {
                  portfolioItem: item.id,
                  countermeasureLibrary: mapping.countermeasureLibrary,
                  requirementIds: [requirement.id],
                },
                {
                  onSuccess: (control) =>
                    toast.success(
                      control.created
                        ? t('suggestedControls.controlCreated', { number: control.displayNumber })
                        : t('suggestedControls.controlAdded', { number: control.displayNumber })
                    ),
                  onError: showError,
                }
              )
            }
          >
            {t('suggestedControls.createControl')}
          </Button>
        </div>
      ))}
    </div>
  )
}

function LinkControlsDialog({
  requirement,
  item,
  onClose,
}: {
  requirement: Requirement
  item: PortfolioItem
  onClose: () => void
}) {
  const { t } = useTranslation(['verifications', 'common'])
  const [selected, setSelected] = useState<number[]>([])
  const { data: controls = [] } = useControls(item.id, false)
  const { data: mappings = [] } = useCountermeasureMappings(requirement.id)
  const link = useLinkControls(requirement.id, item.id)
  const { available, existing } = suggestions(mappings, controls, requirement, item)
  const suggestedIds = new Set(existing.map((control) => control.id))

  return (
    <FormDialog
      values={selected}
      title={t('linkControlsDialog.addControlsTo', { code: requirement.code })}
      submitLabel={t('common:add')}
      isPending={link.isPending}
      canSubmit={selected.length > 0}
      error={link.error}
      className="sm:max-w-2xl"
      onSubmit={() =>
        link.mutate(selected, {
          onSuccess: () => {
            toast.success(t('linkControlsDialog.controlsAdded', { count: selected.length }))
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <CheckList
        legend={t('common:controls')}
        choices={available.map((control) => ({
          id: control.id,
          label: [
            `${control.displayNumber} ${control.name}`,
            CONTROL_STATUS_LABELS[control.status],
            VERIFICATION_LABELS[control.verification],
            suggestedIds.has(control.id) && 'suggested',
          ]
            .filter(Boolean)
            .join(' · '),
        }))}
        selected={selected}
        onChange={setSelected}
      />
    </FormDialog>
  )
}
