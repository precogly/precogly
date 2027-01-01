import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useUpdateInvitation } from '@/features/organization/api/organizations'
import { highestAllowed, levelsOf } from '@/features/organization/lib/presets'
import type { AccessLevels, Invitation } from '@/features/organization/types/organization'
import { FormDialog } from './FormDialog'
import { LevelSelects } from './LevelSelects'
import { OrgUnitAdminField } from './OrgUnitAdminField'

export function EditInvitationDialog({
  invitation,
  limit,
  onClose,
}: {
  invitation: Invitation
  /** The most the person may give there. */
  limit: AccessLevels
  onClose: () => void
}) {
  const { t } = useTranslation(['organization', 'common'])
  const updateInvitation = useUpdateInvitation()
  const [levels, setLevels] = useState<AccessLevels>(() => levelsOf(invitation))
  const [isOrgUnitAdmin, setIsOrgUnitAdmin] = useState(invitation.isOrgUnitAdmin)

  return (
    <FormDialog
      values={{ levels, isOrgUnitAdmin }}
      title={t('editInvitationDialog.editInvitationFor', { email: invitation.email })}
      description={invitation.orgUnitName ?? invitation.portfolioItemName ?? undefined}
      submitLabel={t('common:save')}
      isPending={updateInvitation.isPending}
      error={updateInvitation.error}
      className="sm:max-w-xl"
      onSubmit={() =>
        updateInvitation.mutate(
          { id: invitation.id, data: { ...levels, isOrgUnitAdmin } },
          {
            onSuccess: () => {
              toast.success(t('editInvitationDialog.invitationSaved'))
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <LevelSelects
        levels={levels}
        highest={highestAllowed(limit, levelsOf(invitation))}
        onChange={setLevels}
      />
      {invitation.orgUnitName && (
        <OrgUnitAdminField
          orgUnitName={invitation.orgUnitName}
          checked={isOrgUnitAdmin}
          onChange={setIsOrgUnitAdmin}
        />
      )}
    </FormDialog>
  )
}
