import { useState } from 'react'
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
          <CardTitle className="text-base">Risks in this assessment</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <WithoutThreatModel itemNames={covered.withoutThreatModel} />
          {covered.risks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No risks to review yet.</p>
          ) : (
            <RiskTable
              risks={covered.risks}
              action={
                canChange
                  ? (risk) => (
                      <Button size="sm" variant="ghost" onClick={() => setLeaving(risk)}>
                        Leave out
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
            <CardTitle className="text-base">Left out</CardTitle>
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
                      Take back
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
  const [reason, setReason] = useState('')
  const leaveOut = useLeaveOut(assessment.id)
  return (
    <FormDialog
      title={`Leave out "${risk.name}"`}
      submitLabel="Leave out"
      isPending={leaveOut.isPending}
      canSubmit={!!reason.trim()}
      error={leaveOut.error}
      onSubmit={() => leaveOut.mutate({ risk: risk.id, reason }, { onSuccess: onClose })}
      onClose={onClose}
    >
      <TextAreaField
        label="Reason *"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </FormDialog>
  )
}
