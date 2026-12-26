import { useState } from 'react'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { errorMessage } from '@/lib/error-message'
import { useDeleteControls } from '../../api/controls'
import type { Control } from '../../types/control'

const numbersOf = (controls: Control[]) =>
  controls.map(({ displayNumber }) => displayNumber).join(', ')

/** Delete, for one control or several. One with reviewed evidence goes out of
 *  use and keeps its record, which needs a reason. */
export function DeleteControlsDialog({
  controls,
  onDone,
  onClose,
}: {
  controls: Control[]
  /** With the controls that are gone, or wait for approval. */
  onDone: (done: Control[]) => void
  onClose: () => void
}) {
  // What could not be deleted stays in the dialog, with why.
  const [remaining, setRemaining] = useState(controls)
  const [reason, setReason] = useState('')
  const deleteControls = useDeleteControls()
  const kept = remaining.filter(({ hasReviewedEvidence }) => hasReviewedEvidence)
  const gone = remaining.filter(({ hasReviewedEvidence }) => !hasReviewedEvidence)
  const failed = deleteControls.data?.failed ?? []

  const submit = () =>
    deleteControls.mutate(
      { controls: remaining, reason: reason.trim() },
      {
        onSuccess: (outcome) => {
          if (outcome.deleted.length > 0) toast.success(`${numbersOf(outcome.deleted)} deleted`)
          if (outcome.kept.length > 0) {
            toast.success(`${numbersOf(outcome.kept)} deleted. The record is kept.`)
          }
          if (outcome.waiting.length > 0) {
            toast.info(
              `${numbersOf(outcome.waiting)}: waiting for approval. Nothing changes until someone approves it.`
            )
          }
          onDone([...outcome.deleted, ...outcome.kept, ...outcome.waiting])
          if (outcome.failed.length === 0) onClose()
          else setRemaining(outcome.failed.map(({ control }) => control))
        },
      }
    )

  return (
    <FormDialog
      title={
        remaining.length === 1
          ? `Delete ${remaining[0].displayNumber}?`
          : `Delete ${remaining.length} controls?`
      }
      submitLabel="Delete"
      isPending={deleteControls.isPending}
      canSubmit={kept.length === 0 || reason.trim() !== ''}
      error={deleteControls.error}
      destructive
      onSubmit={submit}
      onClose={onClose}
    >
      {gone.length > 0 && (
        <p className="text-sm">
          <b>{numbersOf(gone)}</b>: deleted for good, and taken off every threat and requirement.
        </p>
      )}
      {kept.length > 0 && (
        <>
          <p className="text-sm">
            <b>{numbersOf(kept)}</b>: has reviewed evidence, so it goes out of use and its record is
            kept. Someone may have to approve this first.
          </p>
          <div className="space-y-2">
            <Label htmlFor="delete-reason">Reason</Label>
            <Textarea
              id="delete-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
        </>
      )}
      {failed.map(({ control, error }) => (
        <p key={control.id} role="alert" className="text-sm text-destructive">
          {control.displayNumber}: {errorMessage(error)}
        </p>
      ))}
    </FormDialog>
  )
}
