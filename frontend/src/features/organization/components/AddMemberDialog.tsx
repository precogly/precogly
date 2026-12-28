import { useState } from 'react'
import { toast } from 'sonner'
import { useAddMember } from '@/features/organization/api/organizations'
import { broughtDown, PRESET_LEVELS } from '@/features/organization/lib/presets'
import type { AccessLevels, OrgUnit } from '@/features/organization/types/organization'
import { treeRows } from '@/lib/tree'
import { ChoiceField } from './ChoiceField'
import { FormDialog } from './FormDialog'
import {
  InvitationResultDialog,
  type InvitationResult,
} from './InvitationResultDialog'
import { invitationMessage } from '@/features/organization/lib/invitation-message'
import { LevelSelects } from './LevelSelects'
import { OrgUnitAdminField } from './OrgUnitAdminField'
import { TextField } from './TextField'

/** ``units`` are the OUs the person may add people to. */
export function AddMemberDialog({
  units,
  initialEmail = '',
  onClose,
}: {
  units: OrgUnit[]
  initialEmail?: string
  onClose: () => void
}) {
  const addMember = useAddMember()
  const [email, setEmail] = useState(initialEmail)
  const [unitId, setUnitId] = useState(() =>
    String(treeRows(units)[0]?.node.id ?? '')
  )
  const [chosenLevels, setLevels] = useState<AccessLevels>(PRESET_LEVELS.engineer)
  const [isOrgUnitAdmin, setIsOrgUnitAdmin] = useState(false)
  const [result, setResult] = useState<InvitationResult | null>(null)
  const unit = units.find((other) => String(other.id) === unitId)
  const highest = unit?.mayGive ?? undefined
  const levels = highest ? broughtDown(chosenLevels, highest) : chosenLevels

  const submit = () => {
    if (!unit) return
    const address = email.trim()
    addMember.mutate(
      { email: address, orgUnit: unit.id, isOrgUnitAdmin, ...levels },
      {
        onSuccess: ({ invitation, emailSent, emailProblem }) => {
          if (!invitation) {
            toast.success(`Added ${address} to ${unit.name}`)
            onClose()
            return
          }
          setResult({
            title: `Invited ${address}`,
            message: invitationMessage(address, emailSent, emailProblem),
            link: invitation.link,
          })
        },
      }
    )
  }

  if (result) return <InvitationResultDialog result={result} onClose={onClose} />

  return (
    <FormDialog
      title="Add member"
      description="Someone without an account gets an invitation."
      submitLabel="Add member"
      isPending={addMember.isPending}
      canSubmit={Boolean(email.trim() && unit)}
      error={addMember.error}
      className="sm:max-w-xl"
      onSubmit={submit}
      onClose={onClose}
    >
      <TextField
        label="Email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        required
      />
      <ChoiceField
        label="OU"
        value={unitId}
        placeholder="Choose an OU"
        choices={treeRows(units).map(({ node, depth }) => ({
          value: String(node.id),
          label: node.name,
          depth,
        }))}
        onChange={setUnitId}
      />
      <LevelSelects levels={levels} highest={highest} onChange={setLevels} />
      {unit && (
        <OrgUnitAdminField
          orgUnitName={unit.name}
          checked={isOrgUnitAdmin}
          onChange={setIsOrgUnitAdmin}
        />
      )}
      {unit && unit.parent === null && (
        <p className="text-sm text-muted-foreground">
          {unit.name} is the root OU. Its members reach every item, including ones added later.
        </p>
      )}
    </FormDialog>
  )
}
