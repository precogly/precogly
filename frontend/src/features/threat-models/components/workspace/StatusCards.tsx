/** Where the working copy stands, its threat counts and what needs attention. */

import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { REVIEW_KIND_LABELS } from '@/features/portfolio/types/sign-off'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckLinks } from '@/features/threat-models/components/versions/ChecksList'
import {
  signOffStatus,
} from '@/features/threat-models/components/versions/labels'
import { useModelChanges, useVersions } from '@/features/threat-models/api/versions'
import type { ModelCheck, ThreatCounts, ThreatModel } from '@/features/threat-models/types/core'
import { formatDate } from '@/lib/format'

export function StatusCard({ threatModel }: { threatModel: ThreatModel }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const signOff = threatModel.signOff
  const last = signOff?.lastVersion
  const { data: changes } = useModelChanges(threatModel.id)
  const { data: versions = [] } = useVersions(threatModel.id)

  const notes = (changes?.results ?? []).filter(
    (line) => line.kind === 'note' && (!last?.signedAt || line.createdAt > last.signedAt)
  )
  const sentBack =
    signOff?.state === 'changes-requested'
      ? versions
          .find((version) => version.state === 'changes-requested')
          ?.reviews.find((review) => review.kind === 'changes-requested')
      : undefined
  const review = signOff?.lastReview

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{t('common:status')}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">{t('common:status')}</dt>
          <dd>{signOffStatus(signOff)}</dd>
          <dt className="text-muted-foreground">{t('statusCard.lastVersion')}</dt>
          <dd>
            {last ? (
              <Link to={`/threat-models/${threatModel.id}/versions/${last.number}`} className="underline">
                {t('statusCard.versionSigned', {
                  number: last.number,
                  date: formatDate(last.signedAt),
                  person: last.signedBy,
                })}
              </Link>
            ) : (
              t('statusCard.noneYet')
            )}
            {review && (
              <span>
                {' '}
                {t('statusCard.reviewedBy', { reviewer: review.reviewer, reviewKind: REVIEW_KIND_LABELS[review.kind].toLowerCase() })}
              </span>
            )}
          </dd>
          {sentBack && (
            <>
              <dt className="text-muted-foreground">{t('statusCard.changesRequested')}</dt>
              <dd className="whitespace-pre-line">{sentBack.comment}</dd>
            </>
          )}
          {notes.length > 0 && (
            <>
              <dt className="text-muted-foreground">{t('statusCard.notesSince')}</dt>
              <dd>{notes.map((note) => `"${note.summary}"`).join(' · ')}</dd>
            </>
          )}
        </dl>
      </CardContent>
    </Card>
  )
}

export function ThreatCountsCard({ counts }: { counts: ThreatCounts }) {
  const { t } = useTranslation('threat-models')
  const figures = [
    { label: t('threatCountsCard.exposed'), value: counts.exposed },
    { label: t('threatCountsCard.beingAddressed'), value: counts.beingAddressed },
    { label: t('threatCountsCard.mitigated'), value: counts.mitigated },
    {
      label: counts.setAsideHigh > 0 ? t('threatCountsCard.setAsideHighOrAbove', { setAsideHigh: counts.setAsideHigh }) : t('threatCountsCard.setAside'),
      value: counts.setAside,
    },
  ]
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{t('threatCountsCard.threats', { total: counts.total })}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-6 gap-y-2">
        {figures.map((figure) => (
          <p key={figure.label} className="text-sm">
            <span className="text-xl font-semibold tabular-nums">{figure.value}</span>{' '}
            <span className="text-muted-foreground">{figure.label}</span>
          </p>
        ))}
      </CardContent>
    </Card>
  )
}

const ATTENTION_LABELS: Record<string, string> = {
  get 'no-rationale'() {
    return i18n.t('threat-models:attentionLabels.noRationale')
  },
  get 'not-rated'() {
    return i18n.t('threat-models:attentionLabels.notRated')
  },
  get 'not-triaged'() {
    return i18n.t('threat-models:attentionLabels.notTriaged')
  },
  get exposed() {
    return i18n.t('threat-models:attentionLabels.exposed')
  },
  get 'type-changed'() {
    return i18n.t('threat-models:attentionLabels.typeChanged')
  },
  get failing() {
    return i18n.t('threat-models:attentionLabels.failing')
  },
  get 'no-longer-inherited'() {
    return i18n.t('threat-models:attentionLabels.noLongerInherited')
  },
  get 'open-assumptions'() {
    return i18n.t('threat-models:attentionLabels.openAssumptions')
  },
}

export function NeedsAttentionCard({
  threatModelId,
  checks,
  onOpenDetails,
}: {
  threatModelId: string
  checks: ModelCheck[]
  onOpenDetails: () => void
}) {
  const { t } = useTranslation('threat-models')
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium">{t('needsAttentionCard.needsAttention', { count: checks.length })}</CardTitle>
      </CardHeader>
      <CardContent>
        {checks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('needsAttentionCard.nothingNeedsAttention')}</p>
        ) : (
          <ul className="divide-y">
            {checks.map((check) => (
              <li key={check.kind} className="flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
                <span className="w-32 shrink-0 font-medium">
                  {ATTENTION_LABELS[check.kind] ?? check.kind}
                </span>
                <span className="flex-1">{check.message}</span>
                <span>
                  <CheckLinks threatModelId={threatModelId} check={check} />
                </span>
                {check.kind === 'open-assumptions' && (
                  <Button variant="link" size="sm" className="h-auto p-0" onClick={onOpenDetails}>
                    {t('needsAttentionCard.openDetails')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
