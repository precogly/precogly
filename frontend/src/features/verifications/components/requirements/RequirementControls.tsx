import { useState } from 'react'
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
  const [linking, setLinking] = useState(false)
  const [unlinking, setUnlinking] = useState<RequirementControl | null>(null)
  const unlink = useUnlinkControl(requirement.id, item.id)
  const link = useLinkControls(requirement.id, item.id)

  const unlinkNow = (control: RequirementControl, reason?: string) =>
    unlink.mutate(
      { control: control.id, reason },
      {
        onSuccess: (response) => {
          announceChange(response, `${control.displayNumber} removed`)
          setUnlinking(null)
        },
        onError: (error) => {
          if (reason === undefined) toast.error(errorMessage(error))
        },
      }
    )

  return (
    <section className="space-y-2" aria-label="Controls">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Controls that satisfy it</h3>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
            Add controls
          </Button>
        )}
      </div>
      {requirement.controls.length === 0 ? (
        <p className="text-sm text-muted-foreground">No control yet.</p>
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
                  control.ownedByItem !== item.id && 'inherited',
                  control.fromThreat && 'follows the threat',
                  !control.counts && "doesn't count here",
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
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {requirement.removedControls.map((removed) => (
        <p key={removed.id} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            The threat also has {removed.displayNumber} {removed.name}, removed here
            {removed.removedBy && ` by ${personName(removed.removedBy)}`}.
          </span>
          {canWrite && requirement.portfolioItem === item.id && (
            <Button
              size="sm"
              variant="outline"
              disabled={link.isPending}
              onClick={() =>
                link.mutate([removed.id], {
                  onSuccess: () => toast.success(`${removed.displayNumber} added back`),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              Add back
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
          title={`Remove ${unlinking.displayNumber}`}
          description="This control is Failing, so a second person approves taking it off."
          submitLabel="Ask for approval"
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
      <p className="font-medium">Suggested by the library</p>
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
                onSuccess: () => toast.success(`${control.displayNumber} added`),
                onError: showError,
              })
            }
          >
            Add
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
                      `${control.displayNumber} ${control.created ? 'created' : 'added'}`
                    ),
                  onError: showError,
                }
              )
            }
          >
            Create control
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
  const [selected, setSelected] = useState<number[]>([])
  const { data: controls = [] } = useControls(item.id, false)
  const { data: mappings = [] } = useCountermeasureMappings(requirement.id)
  const link = useLinkControls(requirement.id, item.id)
  const { available, existing } = suggestions(mappings, controls, requirement, item)
  const suggestedIds = new Set(existing.map((control) => control.id))

  return (
    <FormDialog
      title={`Add controls to ${requirement.code}`}
      submitLabel="Add"
      isPending={link.isPending}
      canSubmit={selected.length > 0}
      error={link.error}
      className="sm:max-w-2xl"
      onSubmit={() =>
        link.mutate(selected, {
          onSuccess: () => {
            toast.success(selected.length === 1 ? 'Control added' : 'Controls added')
            onClose()
          },
        })
      }
      onClose={onClose}
    >
      <CheckList
        legend="Controls"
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
