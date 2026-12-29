/** "Attest as v4", or "Submit for review" where the organization asks for approval. */

import { useId, useState } from 'react'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { ListState } from '@/features/organization/components/ListState'
import { useBeforeSigning, useSignVersion } from '@/features/threat-models/api/versions'
import type { BeforeSigning, ThreatModel } from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'
import { ChangeGroups } from './ChangeGroups'
import { ChecksList, SetAsideTable } from './ChecksList'
import { isBlocked } from './labels'

export function SignDialog({
  threatModel,
  needsApproval,
  onClose,
}: {
  threatModel: ThreatModel
  needsApproval: boolean
  onClose: () => void
}) {
  const { data, error: loadError } = useBeforeSigning(threatModel.id)
  const sign = useSignVersion(threatModel.id, needsApproval ? 'submit' : 'attest')
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const noteId = useId()
  const confirmId = useId()

  const nextNumber = data?.nextNumber ?? (threatModel.signOff?.lastVersion?.number ?? 0) + 1
  const blocked = !!data && isBlocked(data.checks)

  const submit = () =>
    sign.mutate(note.trim(), {
      onSuccess: () => {
        toast.success(needsApproval ? 'Submitted for review' : `Attested as v${nextNumber}`)
        onClose()
      },
    })

  return (
    <FormDialog
      title={needsApproval ? 'Submit for review' : `Attest as v${nextNumber}`}
      submitLabel={needsApproval ? 'Submit for review' : 'Attest'}
      isPending={sign.isPending}
      canSubmit={!!data && !blocked && confirmed}
      error={sign.error}
      className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
      onSubmit={submit}
      onClose={onClose}
    >
      {!data ? (
        <ListState error={loadError} />
      ) : (
        <>
          <Comparison data={data} />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Checks</h3>
            {blocked && (
              <p role="alert" className="text-sm text-destructive">
                Give the reason for each set-aside threat that has none, then try again.
              </p>
            )}
            <ChecksList threatModelId={threatModel.id} checks={data.checks} />
          </div>
          <SetAsideTable threats={data.setAside} />
          <div className="space-y-2">
            <Label htmlFor={noteId}>Note (optional)</Label>
            <Textarea id={noteId} value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id={confirmId}
              checked={confirmed}
              onCheckedChange={(checked) => setConfirmed(checked === true)}
            />
            <Label htmlFor={confirmId} className="leading-snug">
              I confirm this threat model describes {threatModel.portfolioItemName} as it is today, to
              the best of my knowledge.
            </Label>
          </div>
        </>
      )}
    </FormDialog>
  )
}

function Comparison({ data }: { data: BeforeSigning }) {
  const last = data.lastVersion
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">
        {last
          ? `Changes since v${last.number} · ${formatDate(last.signedAt)} · ${last.signedBy ?? ''}`
          : 'This is the first version'}
      </h3>
      <ChangeGroups groups={data.changes} />
    </div>
  )
}
