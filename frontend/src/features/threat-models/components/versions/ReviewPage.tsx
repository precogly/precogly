/** The copy that waits for approval: what changed, the checks, approve or send back. */

import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FormError } from '@/features/organization/components/FormError'
import { ListState } from '@/features/organization/components/ListState'
import { ApiError } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { VersionContent } from '@/features/reports/VersionContent'
import {
  useApproveVersion,
  useBeforeSigning,
  useCompare,
  useRequestChanges,
  useVersion,
} from '@/features/threat-models/api/versions'
import type { ThreatModel, ThreatModelVersion } from '@/features/threat-models/types/core'
import { ChangeGroups } from './ChangeGroups'
import { ChecksList, SetAsideTable } from './ChecksList'
import { ExportButton } from './ExportButton'
import { personName, reverseChanges } from './labels'

export function ReviewPage({
  threatModel,
  canApprove,
}: {
  threatModel: ThreatModel
  canApprove: boolean
}) {
  const { t } = useTranslation('threat-models')
  const { data: version, isLoading } = useVersion(threatModel.id, 'review')

  if (isLoading) return <ListState />
  if (!version) return <p className="py-10 text-center text-muted-foreground">{t('reviewPage.nothingIsInReview')}</p>

  return (
    <div className="space-y-4">
      <SubmittedChanges threatModel={threatModel} />
      <CurrentChecks threatModelId={threatModel.id} />
      <Decision threatModelId={threatModel.id} version={version} canApprove={canApprove} />
      <VersionContent threatModelId={Number(threatModel.id)} versionNumber="review" />
    </div>
  )
}

function SubmittedChanges({ threatModel }: { threatModel: ThreatModel }) {
  const { t } = useTranslation('threat-models')
  const lastNumber = threatModel.signOff?.lastVersion?.number ?? null
  // The server compares onwards from the submitted copy, so the answer is turned round.
  const { data: groups, error } = useCompare(
    threatModel.id,
    lastNumber ? { from: 'review', to: lastNumber } : null
  )

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>
            {lastNumber ? t('submittedChanges.changesSinceV', { lastNumber }) : t('submittedChanges.thisIsTheFirstVersion')}
          </CardTitle>
          <ExportButton threatModelId={threatModel.id} version="review" />
        </div>
      </CardHeader>
      {lastNumber && (
        <CardContent>
          {groups ? <ChangeGroups groups={reverseChanges(groups)} /> : <ListState error={error} />}
        </CardContent>
      )}
    </Card>
  )
}

function CurrentChecks({ threatModelId }: { threatModelId: string }) {
  const { t } = useTranslation('threat-models')
  const { data, error } = useBeforeSigning(threatModelId)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('currentChecks.checks')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t('currentChecks.readFromTheWorkingCopyAs')}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {data ? (
          <>
            <ChecksList threatModelId={threatModelId} checks={data.checks} />
            <SetAsideTable threats={data.setAside} />
          </>
        ) : (
          <ListState error={error} />
        )}
      </CardContent>
    </Card>
  )
}

function Decision({
  threatModelId,
  version,
  canApprove,
}: {
  threatModelId: string
  version: ThreatModelVersion
  canApprove: boolean
}) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const commentId = useId()
  const reasonId = useId()
  const [comment, setComment] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const approve = useApproveVersion(threatModelId)
  const requestChanges = useRequestChanges(threatModelId)

  // The server asks for a reason when an Admin approves their own submission.
  const asksForReason =
    approve.error instanceof ApiError &&
    !!(approve.error.data as { overrideReason?: unknown } | undefined)?.overrideReason

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('decision.review')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t('decision.submittedBy', { personName: personName(version.submittedBy), date: formatDate(version.submittedAt) })}
        </p>
        {version.note && <p className="whitespace-pre-line text-sm">{version.note}</p>}
      </CardHeader>
      {canApprove && (
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor={commentId}>{t('decision.comment')}</Label>
            <Textarea
              id={commentId}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={3}
            />
          </div>
          {asksForReason && (
            <div className="space-y-2">
              <Label htmlFor={reasonId}>{t('decision.reasonForApprovingYourOwnSubmission')}</Label>
              <Textarea
                id={reasonId}
                value={overrideReason}
                onChange={(event) => setOverrideReason(event.target.value)}
                rows={2}
              />
            </div>
          )}
          <FormError error={approve.error ?? requestChanges.error} />
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={!comment.trim() || requestChanges.isPending}
              title={comment.trim() ? undefined : t('decision.writeWhatHasToChangeFirst')}
              onClick={() =>
                requestChanges.mutate(comment.trim(), {
                  onSuccess: () => {
                    toast.success(t('decision.changesRequested'))
                    navigate(`/threat-models/${threatModelId}/overview`)
                  },
                })
              }
            >
              {t('decision.requestChanges')}
            </Button>
            <Button
              disabled={approve.isPending}
              onClick={() =>
                approve.mutate(
                  { comment: comment.trim(), overrideReason: overrideReason.trim() },
                  {
                    onSuccess: (approved) => {
                      toast.success(t('decision.approvedAsV', { number: approved.number }))
                      navigate(`/threat-models/${threatModelId}/versions/${approved.number}`)
                    },
                  }
                )
              }
            >
              {t('decision.approveAndFreeze')}
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
