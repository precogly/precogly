/** Settings, People and access: one row per membership, and open invitations. */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import {
  useCancelInvitation,
  useInvitations,
  useOrgUnits,
  usePeople,
  useRenewInvitation,
} from '@/features/organization/api/organizations'
import { AddMemberDialog } from '@/features/organization/components/AddMemberDialog'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { copyText } from '@/features/organization/components/copy-text'
import { EditInvitationDialog } from '@/features/organization/components/EditInvitationDialog'
import { EditMemberDialog } from '@/features/organization/components/EditMemberDialog'
import {
  InvitationResultDialog,
  type InvitationResult,
} from '@/features/organization/components/InvitationResultDialog'
import { invitationMessage } from '@/features/organization/lib/invitation-message'
import { ListState } from '@/features/organization/components/ListState'
import { PeopleTableRow } from '@/features/organization/components/PeopleTableRow'
import { SettingsPageHeader } from '@/features/organization/components/SettingsPageHeader'
import { peopleRows, type PeopleRow } from '@/features/organization/lib/people-rows'
import { EVERY_LEVEL, NO_LEVELS } from '@/features/organization/lib/presets'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useShownAreas } from '@/features/organization/components/useShownAreas'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import type { Invitation } from '@/features/organization/types/organization'
import { errorMessage } from '@/lib/error-message'

type OpenDialog =
  | { kind: 'add'; email?: string }
  | { kind: 'edit'; row: PeopleRow }
  | { kind: 'cancel'; invitation: Invitation }
  | { kind: 'link'; result: InvitationResult }
  | null

export function PeopleSettings() {
  const { t } = useTranslation(['organization', 'common'])
  const accounts = usePeople()
  const invitations = useInvitations()
  const units = useOrgUnits()
  const items = usePortfolioItems()
  const areas = useShownAreas()
  const { user } = useAuth()
  const { isAdmin } = useWorkspace()
  const renewInvitation = useRenewInvitation()
  const cancelInvitation = useCancelInvitation()
  const [dialog, setDialog] = useState<OpenDialog>(null)

  if (!accounts.data || !invitations.data || !units.data) {
    return <ListState error={accounts.error ?? invitations.error ?? units.error} />
  }

  const close = () => {
    setDialog(null)
    cancelInvitation.reset()
  }

  const copyLink = async (invitation: Invitation) => {
    if (await copyText(invitation.link)) return
    setDialog({
      kind: 'link',
      result: {
        title: t('peopleSettings.invitationFor', { email: invitation.email }),
        message: t('peopleSettings.sendThisLinkToThem'),
        link: invitation.link,
      },
    })
  }

  const renew = (invitation: Invitation) =>
    renewInvitation.mutate(invitation.id, {
      onSuccess: ({ invitation: renewed, emailSent, emailProblem }) =>
        setDialog({
          kind: 'link',
          result: {
            title: t('peopleSettings.renewedTheInvitationFor', { email: invitation.email }),
            message: invitationMessage(invitation.email, emailSent, emailProblem),
            link: renewed?.link ?? invitation.link,
          },
        }),
      onError: (error) => toast.error(errorMessage(error)),
    })

  const managedUnits = units.data.filter((unit) => unit.mayGive)
  const limitIn = (unitId: number | null | undefined) =>
    units.data.find((unit) => unit.id === unitId)?.mayGive ?? NO_LEVELS
  const invitationLimit = (invitation: Invitation) => {
    if (isAdmin) return EVERY_LEVEL
    if (invitation.orgUnit) return limitIn(invitation.orgUnit)
    return items.data?.find((item) => item.id === invitation.portfolioItem)?.mayShare ?? NO_LEVELS
  }
  const editing = dialog?.kind === 'edit' ? dialog.row : undefined

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title={t('peopleSettings.peopleAndAccess')}
        description={
          isAdmin
            ? t('peopleSettings.oneRowPerMembershipAPerson')
            : t('peopleSettings.thePeopleInYourOUsYou')
        }
        actions={
          <Button onClick={() => setDialog({ kind: 'add' })}>
            <Plus className="mr-1 h-4 w-4" />
            {t('peopleSettings.addMember')}
          </Button>
        }
      />

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('peopleSettings.person')}</TableHead>
              <TableHead>{t('peopleSettings.ou')}</TableHead>
              {areas.map(({ area, label }) => (
                <TableHead key={area}>{label}</TableHead>
              ))}
              <TableHead>{t('peopleSettings.preset')}</TableHead>
              <TableHead>{t('common:status')}</TableHead>
              <TableHead>
                <span className="sr-only">{t('common:actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {peopleRows(accounts.data, invitations.data).map((row) => (
              <PeopleTableRow
                key={row.key}
                row={row}
                onEdit={() => setDialog({ kind: 'edit', row })}
                onAddToUnit={(email) => setDialog({ kind: 'add', email })}
                onCopyLink={copyLink}
                onRenew={renew}
                onCancel={(invitation) => setDialog({ kind: 'cancel', invitation })}
              />
            ))}
          </TableBody>
        </Table>
      </Card>

      {dialog?.kind === 'add' && (
        <AddMemberDialog units={managedUnits} initialEmail={dialog.email} onClose={close} />
      )}
      {editing?.kind === 'invitation' && (
        <EditInvitationDialog
          invitation={editing.invitation}
          limit={invitationLimit(editing.invitation)}
          onClose={close}
        />
      )}
      {editing && editing.kind !== 'invitation' && (
        <EditMemberDialog
          account={editing.account}
          membership={editing.kind === 'member' ? editing.membership : undefined}
          // Nobody but an Admin raises their own access.
          limit={
            isAdmin
              ? EVERY_LEVEL
              : editing.kind === 'member' && editing.account.id !== user?.pk
                ? limitIn(editing.membership.orgUnit)
                : NO_LEVELS
          }
          onClose={close}
        />
      )}
      {dialog?.kind === 'link' && (
        <InvitationResultDialog result={dialog.result} onClose={close} />
      )}
      {dialog?.kind === 'cancel' && (
        <ConfirmDialog
          title={t('peopleSettings.cancelTheInvitationFor', { email: dialog.invitation.email })}
          description={t('peopleSettings.itsLinkStopsWorking')}
          confirmLabel={t('peopleSettings.cancelInvitation')}
          isPending={cancelInvitation.isPending}
          error={cancelInvitation.error}
          onConfirm={() =>
            cancelInvitation.mutate(dialog.invitation.id, {
              onSuccess: () => {
                toast.success(t('peopleSettings.invitationCancelled'))
                close()
              },
            })
          }
          onClose={close}
        />
      )}
    </div>
  )
}
