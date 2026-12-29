import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { formatDate } from '@/lib/format'
import { useApproveAssessment, useRequestChanges } from '../api/risks'
import { approvalRule } from '../lib/assessments'
import type { Assessment } from '../types/risk'
import { TextAreaField } from './TextAreaField'

export function ApproveDialog({
  assessment,
  onClose,
}: {
  assessment: Assessment
  onClose: () => void
}) {
  const [accepted, setAccepted] = useState(false)
  const [comment, setComment] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const approve = useApproveAssessment(assessment.id)
  const { user } = useAuth()
  const { organization, isAdmin } = useWorkspace()
  const rule = approvalRule({
    submittedById: assessment.submittedBy?.id,
    personId: user?.pk,
    isAdmin,
    secondApprover: organization?.secondApprover ?? 'strict',
  })

  return (
    <FormDialog
      title={`Approve "${assessment.name}"`}
      submitLabel="Approve"
      isPending={approve.isPending}
      canSubmit={
        accepted &&
        rule !== 'not-allowed' &&
        (rule !== 'needs-reason' || !!overrideReason.trim())
      }
      error={approve.error}
      onSubmit={() =>
        approve.mutate({ comment, overrideReason }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      {rule === 'not-allowed' ? (
        <p className="text-sm">You submitted this, so someone else has to approve it.</p>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <Checkbox
              id="accept-residual"
              checked={accepted}
              onCheckedChange={(checked) => setAccepted(checked === true)}
            />
            <Label htmlFor="accept-residual" className="font-normal leading-snug">
              I accept the residual risk for {assessment.itemName}
              {assessment.nextReview &&
                ` until the next review on ${formatDate(assessment.nextReview)}`}
              .
            </Label>
          </div>
          {rule === 'needs-reason' && (
            <TextAreaField
              label="Why are you approving your own submission? *"
              hint="As an Admin you can approve it with a reason. It is recorded."
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
            />
          )}
          <TextAreaField
            label="Comment"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </>
      )}
    </FormDialog>
  )
}

export function RequestChangesDialog({
  assessment,
  onClose,
}: {
  assessment: Assessment
  onClose: () => void
}) {
  const [comment, setComment] = useState('')
  const requestChanges = useRequestChanges(assessment.id)
  return (
    <FormDialog
      title="Request changes"
      description="The frozen copy is dropped and the assessment is open again."
      submitLabel="Request changes"
      isPending={requestChanges.isPending}
      canSubmit={!!comment.trim()}
      error={requestChanges.error}
      onSubmit={() => requestChanges.mutate(comment, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextAreaField
        label="What has to change *"
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
    </FormDialog>
  )
}
