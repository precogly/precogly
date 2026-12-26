import { useState } from 'react'
import { toast } from 'sonner'
import { useUpdateInvitation } from '@/features/organization/api/organizations'
import { levelsOf } from '@/features/organization/lib/presets'
import type { AccessLevels, Invitation } from '@/features/organization/types/organization'
import { FormDialog } from './FormDialog'
import { LevelSelects } from './LevelSelects'

export function EditInvitationDialog({
  invitation,
  onClose,
}: {
  invitation: Invitation
  onClose: () => void
}) {
  const updateInvitation = useUpdateInvitation()
  const [levels, setLevels] = useState<AccessLevels>(() => levelsOf(invitation))

  return (
    <FormDialog
      title={`Edit invitation for ${invitation.email}`}
      description={invitation.orgUnitName}
      submitLabel="Save"
      isPending={updateInvitation.isPending}
      error={updateInvitation.error}
      className="sm:max-w-xl"
      onSubmit={() =>
        updateInvitation.mutate(
          { id: invitation.id, data: levels },
          {
            onSuccess: () => {
              toast.success('Invitation saved')
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <LevelSelects levels={levels} onChange={setLevels} />
    </FormDialog>
  )
}
