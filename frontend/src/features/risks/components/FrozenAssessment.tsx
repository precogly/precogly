import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { formatDate } from '@/lib/format'
import { useChangedSince } from '../api/risks'
import { fromFrozen, isAboveTarget } from '../lib/assessments'
import { changedCount } from '../lib/labels'
import {
  APPROVAL_METHOD_LABELS,
  CONCLUSION_LABELS,
  STRATEGY_LABELS,
  type Assessment,
  type AssessmentRisks,
} from '../types/risk'
import { ChangedSinceList } from './ChangedSinceList'
import { RiskHighlights } from './RiskHighlights'
import { WithoutThreatModel } from './WithoutThreatModel'

/** The copy as it was submitted. Nothing here can be edited. */
export function FrozenAssessment({
  assessment,
  covered,
}: {
  assessment: Assessment
  covered: Extract<AssessmentRisks, { frozen: true }>
}) {
  const { t } = useTranslation(['risks', 'common'])
  const { data: changes = [] } = useChangedSince(assessment.id)
  const namesOf = (refs: string[]) =>
    refs.map((ref) => covered.names[ref] ?? '').filter(Boolean).join(', ')
  const personName = (person: Assessment['decidedBy']) => person?.name || person?.email

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {t('frozenAssessment.overall')}{' '}<SeverityBadge severity={assessment.overallLevel} />
            {assessment.conclusion && (
              <span>{t('frozenAssessment.conclusion', { conclusion: CONCLUSION_LABELS[assessment.conclusion] })}</span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="whitespace-pre-wrap">{assessment.summary}</p>
          <RiskHighlights
            aboveTarget={covered.risks.map(fromFrozen).filter(isAboveTarget)}
            accepted={covered.risks
              .filter((risk) => risk.responses?.some((response) => response.strategy === 'accept'))
              .map(fromFrozen)}
          />
          {assessment.status === 'completed' && (
            <WithoutThreatModel itemNames={covered.withoutThreatModel} />
          )}
          <TextList label={t('frozenAssessment.recommendations')} entries={assessment.recommendations} />
          <TextList label={t('frozenAssessment.assumptions')} entries={assessment.assumptions} />
          {assessment.nextReview && <p>{t('frozenAssessment.nextReview', { date: formatDate(assessment.nextReview) })}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('frozenAssessment.risksAsSubmitted')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('frozenAssessment.risk')}</TableHead>
                <TableHead>{t('frozenAssessment.inherent')}</TableHead>
                <TableHead>{t('frozenAssessment.residual')}</TableHead>
                <TableHead>{t('frozenAssessment.target')}</TableHead>
                <TableHead>{t('frozenAssessment.response')}</TableHead>
                <TableHead>{t('common:owner')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {covered.risks.map((risk) => (
                <TableRow key={risk.refId} className="align-top">
                  <TableCell className="whitespace-normal">
                    <span className="font-medium">{risk.name}</span>
                    <span className="block text-muted-foreground">{risk.statement}</span>
                    {risk.relatedThreats && (
                      <span className="block text-muted-foreground">
                        {t('frozenAssessment.threats', { namesOf: namesOf(risk.relatedThreats) })}
                      </span>
                    )}
                  </TableCell>
                  <Level level={risk.inherentRisk?.score.level} />
                  <Level level={risk.residualRisk?.score.level} />
                  <Level level={risk.targetRisk?.score.level} />
                  <TableCell className="whitespace-normal">
                    {risk.responses?.map((response) => (
                      <span key={response.refId} className="block">
                        {STRATEGY_LABELS[response.strategy]}
                        {response.controls && ` · ${namesOf(response.controls)}`}
                        {response.description && `: ${response.description}`}
                      </span>
                    ))}
                  </TableCell>
                  <TableCell>{risk.owner && covered.names[risk.owner.ref]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {covered.leftOut.length > 0 && (
            <div className="mt-3 text-sm">
              <p className="font-medium">{t('frozenAssessment.leftOut')}</p>
              {covered.leftOut.map((row) => (
                <p key={row.id}>
                  {row.name}: <span className="text-muted-foreground">{row.reason}</span>
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {changes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{changedCount(changes.length)}</CardTitle>
          </CardHeader>
          <CardContent>
            <ChangedSinceList itemId={assessment.portfolioItem} changes={changes} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('frozenAssessment.signOff')}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-2 text-sm">
            <Row label={t('frozenAssessment.submittedBy')}>
              {personName(assessment.submittedBy)}
              {assessment.submittedAt && `, ${formatDate(assessment.submittedAt)}`}
            </Row>
            {assessment.status === 'completed' ? (
              <Row label={t('frozenAssessment.approver')}>{t('frozenAssessment.someoneWithApproveOnRiskAssessments')}</Row>
            ) : (
              <>
                <Row label={t('frozenAssessment.approvedBy')}>
                  {personName(assessment.decidedBy)}
                  {assessment.decidedAt && `, ${formatDate(assessment.decidedAt)}`}
                </Row>
                {assessment.approvalMethod && (
                  <Row label={t('frozenAssessment.how')}>
                    {APPROVAL_METHOD_LABELS[assessment.approvalMethod]}
                    {assessment.overrideReason && `: ${assessment.overrideReason}`}
                  </Row>
                )}
                {assessment.decisionComment && (
                  <Row label={t('frozenAssessment.comment')}>{assessment.decisionComment}</Row>
                )}
              </>
            )}
          </dl>
        </CardContent>
      </Card>
    </>
  )
}

function Level({ level }: { level: Assessment['overallLevel'] | undefined }) {
  return <TableCell>{level && <SeverityBadge severity={level} />}</TableCell>
}

function TextList({ label, entries }: { label: string; entries: string[] }) {
  if (entries.length === 0) return null
  return (
    <div>
      <p className="font-medium">{label}</p>
      <ul className="list-disc pl-5">
        {entries.map((entry, index) => (
          <li key={index}>{entry}</li>
        ))}
      </ul>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-32 text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}
