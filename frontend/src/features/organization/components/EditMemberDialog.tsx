import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  useCopyResetLink,
  useDeleteMembership,
  useSendReset,
  useSignInOptions,
  useUpdateMembership,
  useUpdatePerson,
} from '@/features/organization/api/organizations'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { highestAllowed, levelsOf, sameLevels } from '@/features/organization/lib/presets'
import type { Account, AccessLevels, Membership } from '@/features/organization/types/organization'
import { ConfirmDialog } from './ConfirmDialog'
import { copyText } from './copy-text'
import { FormDialog } from './FormDialog'
import { LevelSelects } from './LevelSelects'
import { LinkField } from './LinkField'
import { OrgUnitAdminField } from './OrgUnitAdminField'

/** The person, and their levels in one OU when the row is a membership. */
export function EditMemberDialog({
  account,
  membership,
  limit,
  onClose,
}: {
  account: Account
  membership?: Membership
  /** The most the signed-in person may give in that OU. */
  limit: AccessLevels
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const updateMembership = useUpdateMembership()
  const updatePerson = useUpdatePerson()
  const deleteMembership = useDeleteMembership()
  const sendReset = useSendReset()
  const copyResetLink = useCopyResetLink()
  const { data: signInOptions } = useSignInOptions()

  const [levels, setLevels] = useState<AccessLevels | null>(() =>
    membership ? levelsOf(membership) : null
  )
  const { isAdmin: managesAccounts } = useWorkspace()
  const [isOrgUnitAdmin, setIsOrgUnitAdmin] = useState(membership?.isOrgUnitAdmin ?? false)
  const [isAdmin, setIsAdmin] = useState(account.isAdmin)
  const [isActive, setIsActive] = useState(account.isActive)
  const [isRemoving, setIsRemoving] = useState(false)

  const name = account.name || account.email
  const cannotBeAdmin = !account.hasSignedIn && !account.isAdmin

  const save = async () => {
    const personChanges = {
      ...(isAdmin !== account.isAdmin && { isAdmin }),
      ...(isActive !== account.isActive && { isActive }),
    }
    try {
      if (
        membership &&
        levels &&
        (!sameLevels(levels, membership) || isOrgUnitAdmin !== membership.isOrgUnitAdmin)
      ) {
        await updateMembership.mutateAsync({
          id: membership.id,
          data: { ...levels, isOrgUnitAdmin },
        })
      }
      if (Object.keys(personChanges).length > 0) {
        await updatePerson.mutateAsync({ id: account.id, data: personChanges })
      }
    } catch {
      // The dialog shows the server's words.
      return
    }
    toast.success(t('editMemberDialog.saved', { name }))
    onClose()
  }

  if (membership && isRemoving) {
    return (
      <ConfirmDialog
        title={t('editMemberDialog.removeFrom', { name, orgUnitName: membership.orgUnitName })}
        description={t('editMemberDialog.theyLoseWhatThisMembershipGave')}
        confirmLabel={t('common:remove')}
        isPending={deleteMembership.isPending}
        error={deleteMembership.error}
        onConfirm={() =>
          deleteMembership.mutate(membership.id, {
            onSuccess: () => {
              toast.success(t('editMemberDialog.removedFrom', { name, orgUnitName: membership.orgUnitName }))
              onClose()
            },
          })
        }
        onClose={() => setIsRemoving(false)}
      />
    )
  }

  return (
    <FormDialog
      values={{ levels, isOrgUnitAdmin, isAdmin, isActive }}
      title={t('editMemberDialog.edit', { name })}
      description={membership ? `${account.email} · ${membership.orgUnitName}` : account.email}
      submitLabel={t('common:save')}
      isPending={updateMembership.isPending || updatePerson.isPending}
      error={
        updateMembership.error ?? updatePerson.error ?? sendReset.error ?? copyResetLink.error
      }
      className="sm:max-w-xl"
      onSubmit={save}
      onClose={onClose}
    >
      {membership && levels && (
        <>
          <LevelSelects
            levels={levels}
            highest={highestAllowed(limit, levelsOf(membership))}
            onChange={setLevels}
          />
          <OrgUnitAdminField
            orgUnitName={membership.orgUnitName}
            checked={isOrgUnitAdmin}
            onChange={setIsOrgUnitAdmin}
          />
        </>
      )}
      {membership && (
        <Button type="button" variant="outline" size="sm" onClick={() => setIsRemoving(true)}>
          {t('editMemberDialog.removeFromOrgUnit', { orgUnitName: membership.orgUnitName })}
        </Button>
      )}

      {managesAccounts && (
        <>
      <div className="space-y-1">
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            aria-label={t('editMemberDialog.admin')}
            checked={isAdmin}
            disabled={cannotBeAdmin}
            onCheckedChange={(checked) => setIsAdmin(checked === true)}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium">{t('editMemberDialog.admin')}</span>
            <span className="text-muted-foreground">
              {' '}
              {t('editMemberDialog.managesTheOuTreePortfolioTree')}
            </span>
          </span>
        </label>
        {cannotBeAdmin && (
          <p className="text-xs text-muted-foreground pl-7">
            {t('editMemberDialog.onlySomeoneWhoHasSignedIn')}
          </p>
        )}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <Checkbox
          aria-label={t('editMemberDialog.active')}
          checked={isActive}
          onCheckedChange={(checked) => setIsActive(checked === true)}
          className="mt-0.5"
        />
        <span>
          <span className="font-medium">{t('editMemberDialog.active')}</span>
          <span className="text-muted-foreground">{' '}{t('editMemberDialog.canSignIn')}</span>
        </span>
      </label>

      {account.isActive && (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t('editMemberDialog.password')}</p>
          <div className="flex gap-2">
            {signInOptions?.emailIsSetUp && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sendReset.isPending}
                onClick={() =>
                  sendReset.mutate(account.id, {
                    onSuccess: ({ sentTo }) => toast.success(t('editMemberDialog.resetEmailSentTo', { sentTo })),
                  })
                }
              >
                {t('editMemberDialog.sendResetEmail')}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={copyResetLink.isPending}
              onClick={() =>
                copyResetLink.mutate(account.id, { onSuccess: ({ link }) => copyText(link) })
              }
            >
              {t('editMemberDialog.copyResetLink')}
            </Button>
          </div>
          {copyResetLink.data && (
            <LinkField label={t('editMemberDialog.resetLink')} link={copyResetLink.data.link} />
          )}
        </div>
      )}
        </>
      )}
    </FormDialog>
  )
}
