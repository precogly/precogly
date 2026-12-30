import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  const { t } = useTranslation('risks')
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
      values={{ accepted, comment, overrideReason }}
      title={t('approveDialog.approve', { name: assessment.name })}
      submitLabel={t('approveDialog.approveButton')}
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
        <p className="text-sm">{t('approveDialog.youSubmittedThisSoSomeoneElse')}</p>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <Checkbox
              id="accept-residual"
              checked={accepted}
              onCheckedChange={(checked) => setAccepted(checked === true)}
            />
            <Label htmlFor="accept-residual" className="font-normal leading-snug">
              {assessment.nextReview
                ? t('approveDialog.acceptResidualRiskUntil', {
                    itemName: assessment.itemName,
                    date: formatDate(assessment.nextReview),
                  })
                : t('approveDialog.acceptResidualRisk', { itemName: assessment.itemName })}
            </Label>
          </div>
          {rule === 'needs-reason' && (
            <TextAreaField
              label={t('approveDialog.whyAreYouApprovingYourOwn')}
              hint={t('approveDialog.asAnAdminYouCanApprove')}
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
            />
          )}
          <TextAreaField
            label={t('approveDialog.comment')}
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
  const { t } = useTranslation('risks')
  const [comment, setComment] = useState('')
  const requestChanges = useRequestChanges(assessment.id)
  return (
    <FormDialog
      values={comment}
      title={t('requestChangesDialog.requestChanges')}
      description={t('requestChangesDialog.theFrozenCopyIsDroppedAnd')}
      submitLabel={t('requestChangesDialog.requestChanges')}
      isPending={requestChanges.isPending}
      canSubmit={!!comment.trim()}
      error={requestChanges.error}
      onSubmit={() => requestChanges.mutate(comment, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextAreaField
        label={t('requestChangesDialog.whatHasToChange')}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
      />
    </FormDialog>
  )
}
