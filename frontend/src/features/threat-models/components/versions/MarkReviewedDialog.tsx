import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { useMarkReviewed } from '@/features/threat-models/api/versions'
import type { ReviewKind } from '@/features/threat-models/types/core'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'

const OUTCOMES: ReviewKind[] = ['no-concerns', 'changes-suggested']

export function MarkReviewedDialog({
  threatModelId,
  versionNumber,
  onClose,
}: {
  threatModelId: string
  versionNumber: number
  onClose: () => void
}) {
  const { t } = useTranslation('threat-models')
  const [kind, setKind] = useState<ReviewKind>('no-concerns')
  const [comment, setComment] = useState('')
  const commentId = useId()
  const markReviewed = useMarkReviewed(threatModelId, versionNumber)

  return (
    <FormDialog
      values={{ kind, comment }}
      title={t('markReviewedDialog.markVReviewed', { versionNumber })}
      description={t('markReviewedDialog.aReviewNeverChangesTheVersion')}
      submitLabel={t('markReviewedDialog.markReviewed')}
      isPending={markReviewed.isPending}
      canSubmit={kind === 'no-concerns' || !!comment.trim()}
      error={markReviewed.error}
      onSubmit={() =>
        markReviewed.mutate(
          { kind, comment: comment.trim() },
          {
            onSuccess: () => {
              toast.success(t('markReviewedDialog.markedReviewed'))
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      <RadioGroup value={kind} onValueChange={(value) => setKind(value as ReviewKind)}>
        {OUTCOMES.map((outcome) => (
          <div key={outcome} className="flex items-center gap-2">
            <RadioGroupItem id={`${commentId}-${outcome}`} value={outcome} />
            <Label htmlFor={`${commentId}-${outcome}`}>{REVIEW_KIND_LABELS[outcome]}</Label>
          </div>
        ))}
      </RadioGroup>
      <div className="space-y-2">
        <Label htmlFor={commentId}>
          {kind === 'no-concerns'
            ? t('markReviewedDialog.commentOptional')
            : t('markReviewedDialog.commentSuggestions')}
        </Label>
        <Textarea
          id={commentId}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={3}
        />
      </div>
    </FormDialog>
  )
}
