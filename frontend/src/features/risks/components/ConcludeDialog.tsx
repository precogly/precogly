import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { FormError } from '@/features/organization/components/FormError'
import { TextField } from '@/features/organization/components/TextField'
import { useSaveAssessment, useSubmitAssessment } from '../api/risks'
import { fromLive, isAboveTarget, lines } from '../lib/assessments'
import {
  CONCLUSION_LABELS,
  type Assessment,
  type AssessmentRisks,
  type Conclusion,
} from '../types/risk'
import { RiskHighlights } from './RiskHighlights'
import { TextAreaField } from './TextAreaField'

export function ConcludeDialog({
  assessment,
  covered,
  onClose,
}: {
  assessment: Assessment
  covered: Extract<AssessmentRisks, { frozen: false }>
  onClose: () => void
}) {
  const { t } = useTranslation(['risks', 'common'])
  const [form, setForm] = useState({
    conclusion: assessment.conclusion,
    summary: assessment.summary,
    recommendations: assessment.recommendations.join('\n'),
    assumptions: assessment.assumptions.join('\n'),
    nextReview: assessment.nextReview ?? '',
  })
  const change = (changes: Partial<typeof form>) => setForm({ ...form, ...changes })
  const save = useSaveAssessment()
  const submit = useSubmitAssessment(assessment.id)
  const isPending = save.isPending || submit.isPending

  const values = () => ({
    ...form,
    recommendations: lines(form.recommendations),
    assumptions: lines(form.assumptions),
    nextReview: form.nextReview || null,
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.reset()
    submit.mutate(values(), { onSuccess: onClose })
  }

  const saveDraft = () => {
    submit.reset()
    save.mutate({ id: assessment.id, data: values() }, { onSuccess: onClose })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('concludeDialog.conclude')}</DialogTitle>
          <DialogDescription>
            {t('concludeDialog.submittingFreezesACopyOfThe', { count: covered.risks.length })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="flex items-center gap-2 text-sm">
            {t('concludeDialog.overallRisk')}{' '}<SeverityBadge severity={covered.overallLevel} />
            <span className="text-muted-foreground">
              {t('concludeDialog.theHighestResidualOfItsRisks')}
            </span>
          </p>
          <RiskHighlights
            aboveTarget={covered.risks.map(fromLive).filter(isAboveTarget)}
            accepted={covered.risks
              .filter((risk) => risk.responses.some((response) => response.strategy === 'accept'))
              .map(fromLive)}
          />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t('concludeDialog.conclusion')}</legend>
            <RadioGroup
              className="flex flex-wrap gap-4"
              value={form.conclusion}
              onValueChange={(conclusion) => change({ conclusion: conclusion as Conclusion })}
            >
              {Object.entries(CONCLUSION_LABELS).map(([value, label]) => (
                <div key={value} className="flex items-center gap-2">
                  <RadioGroupItem id={`conclusion-${value}`} value={value} />
                  <Label htmlFor={`conclusion-${value}`} className="font-normal">
                    {label}
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          <TextAreaField
            label={t('concludeDialog.summary')}
            value={form.summary}
            onChange={(event) => change({ summary: event.target.value })}
          />
          <TextAreaField
            label={t('concludeDialog.recommendations')}
            hint={t('concludeDialog.onePerLine')}
            value={form.recommendations}
            onChange={(event) => change({ recommendations: event.target.value })}
          />
          <TextAreaField
            label={t('concludeDialog.assumptions')}
            hint={t('concludeDialog.onePerLine')}
            value={form.assumptions}
            onChange={(event) => change({ assumptions: event.target.value })}
          />
          <TextField
            label={t('concludeDialog.nextReview')}
            type="date"
            value={form.nextReview}
            onChange={(event) => change({ nextReview: event.target.value })}
          />
          <p className="text-sm text-muted-foreground">
            {t('concludeDialog.someoneWithApproveOnRiskAssessments')}
          </p>
          <FormError error={submit.error ?? save.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common:cancel')}
            </Button>
            <Button type="button" variant="outline" disabled={isPending} onClick={saveDraft}>
              {t('concludeDialog.saveDraft')}
            </Button>
            <Button
              type="submit"
              disabled={isPending || !form.conclusion || !form.summary.trim()}
            >
              {t('concludeDialog.submitForApproval')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
