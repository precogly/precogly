import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/contexts/AuthContext'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { errorMessage } from '@/lib/error-message'
import { formatDate } from '@/lib/format'
import { useAddComment } from '../../api/activity'
import { useEvidence, useReviewEvidence } from '../../api/evidence'
import type { Evidence, Outcome } from '../../types/evidence'
import { approvalRight } from '../approval-rights'
import { personName } from '../format'
import { EvidenceLinks } from './EvidenceLinks'
import { isReviewComplete, reviewResults, type ReviewAnswers } from './review-form'

export function ReviewEvidenceDialog({
  evidenceId,
  onClose,
}: {
  evidenceId: number
  onClose: () => void
}) {
  const { data: record, error } = useEvidence(evidenceId)
  if (!record) {
    return (
      <FormDialog
        title="Review evidence"
        submitLabel="Save review"
        isPending
        error={error}
        onSubmit={() => {}}
        onClose={onClose}
      >
        {!error && <p className="text-sm text-muted-foreground">Loading</p>}
      </FormDialog>
    )
  }
  return <ReviewForm record={record} onClose={onClose} />
}

function ReviewForm({ record, onClose }: { record: Evidence; onClose: () => void }) {
  const { user } = useAuth()
  const { organization, isAdmin } = useWorkspace()
  const [answers, setAnswers] = useState<ReviewAnswers>({})
  const [overrideReason, setOverrideReason] = useState('')
  const review = useReviewEvidence()
  const addComment = useAddComment()
  const right = approvalRight(record.addedBy?.id, user?.pk, organization?.secondApprover, isAdmin)
  const comments = record.targets.filter((target) => answers[target.id]?.comment?.trim())

  const answer = (targetId: number, change: ReviewAnswers[number]) =>
    setAnswers((current) => ({ ...current, [targetId]: { ...current[targetId], ...change } }))

  const submit = () =>
    review.mutate(
      {
        id: record.id,
        results: reviewResults(record.targets, answers),
        overrideReason: overrideReason.trim(),
      },
      {
        onSuccess: () => {
          toast.success('Review saved')
          onClose()
        },
      }
    )

  const commentOnly = async () => {
    try {
      for (const target of comments) {
        const subject = target.control
          ? { control: target.control }
          : { requirement: target.requirement as number }
        await addComment.mutateAsync({ ...subject, text: answers[target.id].comment!.trim() })
      }
      toast.success('Comment added. The evidence still waits for review.')
      onClose()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <FormDialog
      title={`Evidence from ${personName(record.addedBy)} · ${formatDate(record.addedAt)}`}
      description={record.plan ? `${record.planName} · ${record.name}` : undefined}
      submitLabel="Save review"
      isPending={review.isPending}
      canSubmit={
        right !== 'none' &&
        (right !== 'override' || !!overrideReason.trim()) &&
        isReviewComplete(record.targets, answers)
      }
      error={review.error}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onClose={onClose}
    >
      {record.text && <p className="whitespace-pre-wrap text-sm">{record.text}</p>}
      <EvidenceLinks links={record.links} />
      {right === 'none' && (
        <p className="rounded-md bg-muted p-3 text-sm">
          You added this, so someone else has to review it.
        </p>
      )}
      {record.targets.length === 0 && (
        <p className="text-sm text-muted-foreground">
          An exploratory test changes no status. Saving marks it reviewed.
        </p>
      )}
      {right !== 'none' &&
        record.targets.map((target) => (
          <fieldset key={target.id} className="space-y-2 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              {target.label} {target.name}
            </legend>
            <RadioGroup
              className="flex gap-6"
              value={answers[target.id]?.outcome ?? ''}
              onValueChange={(outcome) => answer(target.id, { outcome: outcome as Outcome })}
            >
              <Label className="flex items-center gap-2 font-normal">
                <RadioGroupItem value="pass" />
                Accept
              </Label>
              <Label className="flex items-center gap-2 font-normal">
                <RadioGroupItem value="fail" />
                Record failure
              </Label>
            </RadioGroup>
            <Textarea
              aria-label={`Comment on ${target.label}`}
              placeholder={
                answers[target.id]?.outcome === 'fail'
                  ? 'What does not work'
                  : 'Comment (optional)'
              }
              required={answers[target.id]?.outcome === 'fail'}
              value={answers[target.id]?.comment ?? ''}
              onChange={(event) => answer(target.id, { comment: event.target.value })}
            />
          </fieldset>
        ))}
      {right === 'override' && (
        <div className="space-y-2">
          <Label htmlFor="override-reason">
            You added this. As an Admin you can approve it with a reason.
          </Label>
          <Textarea
            id="override-reason"
            value={overrideReason}
            onChange={(event) => setOverrideReason(event.target.value)}
          />
        </div>
      )}
      {right !== 'none' && comments.length > 0 && (
        <Button type="button" variant="ghost" size="sm" onClick={commentOnly}>
          Comment without deciding
        </Button>
      )}
    </FormDialog>
  )
}
