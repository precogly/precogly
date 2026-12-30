/** Share an item with a person or an OU, and see who has access. */

import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useCancelInvitation, usePeople } from '@/features/organization/api/organizations'
import { copyText } from '@/features/organization/components/copy-text'
import { FormError } from '@/features/organization/components/FormError'
import { LevelSelects } from '@/features/organization/components/LevelSelects'
import { LinkField } from '@/features/organization/components/LinkField'
import { ListState } from '@/features/organization/components/ListState'
import { invitationMessage } from '@/features/organization/lib/invitation-message'
import {
  broughtDown,
  EVERY_LEVEL,
  highestAllowed,
  levelsOf,
  NO_LEVELS,
  PRESET_LABELS,
  PRESET_LEVELS,
} from '@/features/organization/lib/presets'
import type { AccessLevels } from '@/features/organization/types/organization'
import {
  useGiveAccess,
  useItemSharing,
  useRemoveAccess,
  useRemovePersonAccess,
  useShareItem,
  useUpdatePersonAccess,
} from '@/features/portfolio/api/portfolio'
import { orgUnitChoices, readShareTarget } from '@/features/portfolio/lib/share-target'
import type { ItemSharing } from '@/features/portfolio/types/portfolio'

interface SharedItem {
  id: number
  name: string
}

export function ShareDialog({ item, onClose }: { item: SharedItem; onClose: () => void }) {
  const { t } = useTranslation('portfolio')
  const { data: sharing, error } = useItemSharing(item.id)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('shareDialog.share', { name: item.name })}</DialogTitle>
          <DialogDescription>
            {t('shareDialog.accessCoversEveryItemBelowIt')}
          </DialogDescription>
        </DialogHeader>
        {sharing ? (
          <>
            <AddAccess item={item} sharing={sharing} />
            <WhoHasAccess item={item} sharing={sharing} />
          </>
        ) : (
          <ListState error={error} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function AddAccess({ item, sharing }: { item: SharedItem; sharing: ItemSharing }) {
  const { t } = useTranslation('portfolio')
  const listId = useId()
  const inputId = useId()
  const shareItem = useShareItem()
  const giveAccess = useGiveAccess()
  const { data: people = [] } = usePeople()
  const [text, setText] = useState('')
  const [levels, setLevels] = useState<AccessLevels>(() =>
    broughtDown(PRESET_LEVELS.engineer, sharing.mayGive)
  )
  const [invited, setInvited] = useState<{ message: string; link: string } | null>(null)

  const orgUnits = orgUnitChoices(sharing.orgUnitsToAdd)
  const target = readShareTarget(text, orgUnits)
  const isPending = shareItem.isPending || giveAccess.isPending

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setInvited(null)
    if (target?.kind === 'org-unit') {
      giveAccess.mutate(
        { portfolioItem: item.id, orgUnit: target.id },
        {
          onSuccess: () => {
            toast.success(t('addAccess.nowHasAccessTo', { label: target.label, name: item.name }))
            setText('')
          },
        }
      )
    } else if (target) {
      shareItem.mutate(
        { email: target.email, portfolioItem: item.id, ...levels },
        {
          onSuccess: ({ invitation, emailSent, emailProblem }) => {
            setText('')
            if (invitation) {
              setInvited({
                message: invitationMessage(target.email, emailSent, emailProblem),
                link: invitation.link,
              })
            } else {
              toast.success(t('addAccess.sharedWith', { name: item.name, email: target.email }))
            }
          },
        }
      )
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={inputId}>{t('addAccess.addAPersonOrAnOu')}</Label>
        <div className="flex gap-2">
          <Input
            id={inputId}
            list={listId}
            placeholder={t('addAccess.emailAddressOrTheNameOf')}
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" disabled={!target || isPending}>
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('addAccess.share')}
          </Button>
        </div>
        <datalist id={listId}>
          {orgUnits.map((unit) => (
            <option key={`unit-${unit.id}`} value={unit.label}>
              {t('addAccess.ou')}
            </option>
          ))}
          {people
            .filter((person) => person.isActive)
            .map((person) => (
              <option key={person.id} value={person.email}>
                {person.name}
              </option>
            ))}
        </datalist>
      </div>
      {target?.kind === 'org-unit' ? (
        <p className="text-sm text-muted-foreground">
          {t('addAccess.theMembersOfGetTheirOwn', { label: target.label, name: item.name })}
        </p>
      ) : (
        <LevelSelects levels={levels} highest={sharing.mayGive} onChange={setLevels} />
      )}
      <FormError error={shareItem.error ?? giveAccess.error} />
      {invited && (
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm">{invited.message}</p>
          <LinkField label={t('addAccess.invitationLink')} link={invited.link} />
        </div>
      )}
    </form>
  )
}

function WhoHasAccess({ item, sharing }: { item: SharedItem; sharing: ItemSharing }) {
  const { t } = useTranslation(['portfolio', 'common'])
  const removeOrgUnit = useRemoveAccess()
  const removePerson = useRemovePersonAccess()
  const cancelInvitation = useCancelInvitation()

  const removeButton = (name: string, isPending: boolean, onClick: () => void) => (
    <Button
      variant="ghost"
      size="sm"
      aria-label={t('whoHasAccess.removeFrom', { name, item: item.name })}
      disabled={isPending}
      onClick={onClick}
    >
      {t('common:remove')}
    </Button>
  )

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">{t('whoHasAccess.whoHasAccess')}</h3>
      <ul className="divide-y">
        {sharing.orgUnits.map((unit, index) => (
          <AccessRow
            key={unit.id ?? `owner-${index}`}
            name={t('whoHasAccess.orgUnit', { name: unit.orgUnitName })}
            detail={
              unit.via
                ? t('shareDialog.via', { name: unit.via })
                : unit.owns
                  ? t('shareDialog.ownsThisItem')
                  : t('shareDialog.membersOwnLevels')
            }
          >
            {unit.id !== null &&
              !unit.via &&
              removeButton(unit.orgUnitName, removeOrgUnit.isPending, () =>
                removeOrgUnit.mutate(unit.id as number)
              )}
          </AccessRow>
        ))}
        {sharing.people.map((access) =>
          access.via ? (
            <AccessRow
              key={`person-${access.id}`}
              name={access.person.name || access.person.email}
              detail={t('whoHasAccess.presetVia', {
                preset: PRESET_LABELS[access.preset],
                name: access.via,
              })}
            />
          ) : (
            <PersonRow
              key={`person-${access.id}`}
              access={access}
              mayGive={sharing.mayGive}
              remove={removeButton(
                access.person.name || access.person.email,
                removePerson.isPending,
                () => removePerson.mutate(access.id)
              )}
            />
          )
        )}
        {sharing.invitations.map((invitation) => (
          <AccessRow
            key={`invitation-${invitation.id}`}
            name={invitation.email}
            detail={t('whoHasAccess.presetInvited', { preset: PRESET_LABELS[invitation.preset] })}
          >
            {invitation.link && (
              <Button variant="ghost" size="sm" onClick={() => copyText(invitation.link)}>
                {t('whoHasAccess.copyLink')}
              </Button>
            )}
            {removeButton(invitation.email, cancelInvitation.isPending, () =>
              cancelInvitation.mutate(invitation.id)
            )}
          </AccessRow>
        ))}
      </ul>
      <FormError
        error={removeOrgUnit.error ?? removePerson.error ?? cancelInvitation.error}
      />
    </section>
  )
}

function AccessRow({
  name,
  detail,
  children,
}: {
  name: string
  detail: string
  children?: ReactNode
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 py-1 text-sm">
      <span className="flex-1 font-medium">{name}</span>
      <span className="text-muted-foreground">{detail}</span>
      {children}
    </li>
  )
}

function PersonRow({
  access,
  mayGive,
  remove,
}: {
  access: ItemSharing['people'][number]
  mayGive: AccessLevels
  remove: ReactNode
}) {
  const { t } = useTranslation(['portfolio', 'common'])
  const { user } = useAuth()
  const { isAdmin } = useWorkspace()
  const updateAccess = useUpdatePersonAccess()
  const [levels, setLevels] = useState<AccessLevels | null>(null)
  const name = access.person.name || access.person.email
  // Nobody but an Admin raises their own access.
  const limit = isAdmin ? EVERY_LEVEL : access.person.id === user?.pk ? NO_LEVELS : mayGive

  if (!levels) {
    return (
      <AccessRow name={name} detail={PRESET_LABELS[access.preset]}>
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('personRow.changeTheAccessOf', { name })}
          onClick={() => setLevels(levelsOf(access))}
        >
          {t('personRow.change')}
        </Button>
        {remove}
      </AccessRow>
    )
  }

  return (
    <li className="space-y-3 py-3 text-sm">
      <span className="font-medium">{name}</span>
      <LevelSelects
        levels={levels}
        highest={highestAllowed(limit, levelsOf(access))}
        onChange={setLevels}
      />
      <FormError error={updateAccess.error} />
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={() => setLevels(null)}>
          {t('common:cancel')}
        </Button>
        <Button
          size="sm"
          disabled={updateAccess.isPending}
          onClick={() =>
            updateAccess.mutate(
              { id: access.id, data: levels },
              { onSuccess: () => setLevels(null) }
            )
          }
        >
          {t('common:save')}
        </Button>
      </div>
    </li>
  )
}
