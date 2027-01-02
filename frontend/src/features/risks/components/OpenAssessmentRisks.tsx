import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FormDialog } from '@/features/organization/components/FormDialog'
import { errorMessage } from '@/lib/error-message'
import { useLeaveOut } from '../api/risks'
import type { Assessment, AssessmentRisks, Risk } from '../types/risk'
import { BeforeAfterMatrix } from './BeforeAfterMatrix'
import { RiskTable } from './RiskTable'
import { TextAreaField } from './TextAreaField'
import { WithoutThreatModel } from './WithoutThreatModel'

/** The live risks an open assessment reviews. */
export function OpenAssessmentRisks({
  assessment,
  covered,
  canChange,
}: {
  assessment: Assessment
  covered: Extract<AssessmentRisks, { frozen: false }>
  canChange: boolean
}) {
  const { t } = useTranslation('risks')
  const [leaving, setLeaving] = useState<Risk | null>(null)
  const leaveOut = useLeaveOut(assessment.id)

  const takeBack = (riskId: number) =>
    leaveOut.mutate(
      { risk: riskId, reason: '' },
      { onError: (error) => toast.error(errorMessage(error)) }
    )

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('openAssessmentRisks.risksInThisAssessment')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <WithoutThreatModel itemNames={covered.withoutThreatModel} />
          {covered.risks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('openAssessmentRisks.noRisksToReviewYet')}</p>
          ) : (
            <RiskTable
              risks={covered.risks}
              action={
                canChange
                  ? (risk) => (
                      <Button size="sm" variant="ghost" onClick={() => setLeaving(risk)}>
                        {t('openAssessmentRisks.leaveOut')}
                      </Button>
                    )
                  : undefined
              }
            />
          )}
        </CardContent>
      </Card>
      {covered.leftOut.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('openAssessmentRisks.leftOut')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {covered.leftOut.map((row) => (
                <li key={row.id} className="flex items-center gap-2 py-2">
                  <span className="font-medium">{row.name}</span>
                  <span className="text-muted-foreground">{row.reason}</span>
                  {canChange && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      disabled={leaveOut.isPending}
                      onClick={() => takeBack(row.id)}
                    >
                      {t('openAssessmentRisks.takeBack')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <BeforeAfterMatrix risks={covered.risks} />
      {leaving && (
        <LeaveOutDialog assessment={assessment} risk={leaving} onClose={() => setLeaving(null)} />
      )}
    </>
  )
}

function LeaveOutDialog({
  assessment,
  risk,
  onClose,
}: {
  assessment: Assessment
  risk: Risk
  onClose: () => void
}) {
  const { t } = useTranslation('risks')
  const [reason, setReason] = useState('')
  const leaveOut = useLeaveOut(assessment.id)
  return (
    <FormDialog
      values={reason}
      title={t('leaveOutDialog.leaveOut', { name: risk.name })}
      submitLabel={t('leaveOutDialog.leaveOutButton')}
      isPending={leaveOut.isPending}
      canSubmit={!!reason.trim()}
      error={leaveOut.error}
      onSubmit={() => leaveOut.mutate({ risk: risk.id, reason }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextAreaField
        label={t('leaveOutDialog.reason')}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </FormDialog>
  )
}
