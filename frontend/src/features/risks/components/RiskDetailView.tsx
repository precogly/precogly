import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, Pencil, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { ConfirmDialog } from '@/features/organization/components/ConfirmDialog'
import { ListState } from '@/features/organization/components/ListState'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { ActivityList } from '@/features/verifications/components/ActivityList'
import { ControlDrawer } from '@/features/verifications/components/controls/ControlDrawer'
import { ApiError } from '@/lib/api'
import { ownerLabel } from '@/lib/owner-label'
import { formatDate } from '@/lib/format'
import { useChangedSince, useDeleteRisk, useRisk } from '../api/risks'
import { wordLabel } from '../lib/labels'
import { riskListPath } from '../lib/views'
import {
  METHOD_LABELS,
  RISK_STATUS_LABELS,
  THREAT_STATUS_LABELS,
  type Rating,
  type RiskDetail,
} from '../types/risk'
import { ResidualControls } from './ResidualControls'
import { RiskFormDialog } from './RiskFormDialog'
import { RiskResponses } from './RiskResponses'

export function RiskDetailView({ item, riskId }: { item: PortfolioItem; riskId: number }) {
  const { data: risk, error } = useRisk(riskId)

  if (error instanceof ApiError && error.status === 404) return <NotFoundNotice />
  if (!risk) return <ListState error={error} />
  if (risk.portfolioItem !== item.id) return <NotFoundNotice />
  return <RiskContent item={item} risk={risk} />
}

function RiskContent({ item, risk }: { item: PortfolioItem; risk: RiskDetail }) {
  const { t } = useTranslation(['risks', 'common'])
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [controlId, setControlId] = useState<number | null>(null)
  const remove = useDeleteRisk()
  const navigate = useNavigate()

  return (
    <div className="space-y-4">
      <Link
        to={riskListPath(item.id)}
        className="flex w-fit items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        {t('riskContent.risks')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">{risk.name}</h2>
        <Badge variant="secondary">{RISK_STATUS_LABELS[risk.status]}</Badge>
        <div className="ml-auto flex gap-1">
          <CopyLinkButton path={`/risks/${risk.id}`} />
          {risk.canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="mr-1 h-4 w-4" />
                {t('common:edit')}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('riskContent.deleteTheRisk')}
                onClick={() => setDeleting(true)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      <ChangedSinceNotice risk={risk} />

      <div className="grid gap-3 sm:grid-cols-3">
        <RatingCard title={t('riskContent.inherent')} hint={t('riskContent.beforeAnyControl')} rating={risk.inherent} />
        <RatingCard title={t('riskContent.residual')} hint={t('riskContent.whatIsLeftToday')} rating={risk.residual} />
        <Card>
          <CardContent className="space-y-1">
            <p className="text-sm text-muted-foreground">{t('riskContent.target')}</p>
            <SeverityBadge severity={risk.targetLevel} />
            <p className="text-sm text-muted-foreground">
              {!risk.targetLevel
                ? t('riskContent.noTargetSet')
                : risk.aboveTarget
                  ? t('riskContent.theResidualIsAboveIt')
                  : t('riskContent.atTarget')}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Field label={t('riskContent.statement')} wide>
              <span className="whitespace-pre-wrap">{risk.statement}</span>
            </Field>
            {risk.description && (
              <Field label={t('common:description')} wide>
                <span className="whitespace-pre-wrap">{risk.description}</span>
              </Field>
            )}
            <Field label={t('riskContent.threatens')}>
              {risk.businessObjectives.map((objective) => objective.name).join(', ')}
            </Field>
            <Field label={t('riskContent.domains')}>{risk.domains.map(wordLabel).join(', ')}</Field>
            <Field label={t('common:owner')}>{ownerLabel(risk)}</Field>
            <Field label={t('riskContent.method')}>{METHOD_LABELS[risk.methodology]}</Field>
          </dl>
          <div className="mt-4">
            <ExternalReferences subject={{ risk: risk.id }} canEdit={risk.canEdit} />
          </div>
        </CardContent>
      </Card>

      <ResidualControls risk={risk} onOpenControl={setControlId} />
      <LinkedThreats risk={risk} />
      <RiskResponses risk={risk} onOpenControl={setControlId} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('riskContent.activity')}</CardTitle>
        </CardHeader>
        <CardContent>
          <ActivityList subject={{ risk: risk.id }} canComment={risk.canEdit} />
        </CardContent>
      </Card>

      {editing && <RiskFormDialog item={item} risk={risk} onClose={() => setEditing(false)} />}
      {deleting && (
        <ConfirmDialog
          title={t('riskContent.deleteThisRisk')}
          description={t('riskContent.aRiskThatIsPartOf')}
          confirmLabel={t('common:delete')}
          isPending={remove.isPending}
          error={remove.error}
          onConfirm={() =>
            remove.mutate(risk.id, { onSuccess: () => navigate(riskListPath(item.id)) })
          }
          onClose={() => {
            remove.reset()
            setDeleting(false)
          }}
        />
      )}
      {controlId !== null && (
        <ControlDrawer
          controlId={controlId}
          viewedFromItemId={item.id}
          onClose={() => setControlId(null)}
        />
      )}
    </div>
  )
}

function ChangedSinceNotice({ risk }: { risk: RiskDetail }) {
  const { t } = useTranslation('risks')
  const assessed = risk.lastAssessed
  const { data: changes = [] } = useChangedSince(assessed?.assessment)
  const change = changes.find((row) => row.risk === risk.id)
  if (!assessed || !change) return null
  return (
    <p className="rounded-md border p-3 text-sm">
      {t('changedSinceNotice.changedSinceTheAssessmentApprovedOn', { date: formatDate(assessed.approvedAt) })}
      {change.residualBefore !== change.residualNow && (
        <span className="ml-2 inline-flex items-center gap-1">
          <Trans
            t={t}
            i18nKey="changedSinceNotice.residualChanged"
            components={{
              before: <SeverityBadge severity={change.residualBefore} />,
              after: <SeverityBadge severity={change.residualNow} />,
            }}
          />
        </span>
      )}
    </p>
  )
}

function RatingCard({ title, hint, rating }: { title: string; hint: string; rating: Rating }) {
  const { t } = useTranslation('risks')
  const detail = [
    rating.likelihoodLevel && t('ratingCard.likelihood', { wordLabel: wordLabel(rating.likelihoodLevel).toLowerCase() }),
    rating.impactLevel && t('ratingCard.impact', { wordLabel: wordLabel(rating.impactLevel).toLowerCase() }),
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Card>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground">{title}</p>
        <SeverityBadge severity={rating.level} />
        <p className="text-sm text-muted-foreground">{detail || hint}</p>
      </CardContent>
    </Card>
  )
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children || '-'}</dd>
    </div>
  )
}

function LinkedThreats({ risk }: { risk: RiskDetail }) {
  const { t } = useTranslation('risks')
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('linkedThreats.linkedThreats')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {risk.threats.length === 0 && risk.hiddenThreats === 0 && (
          <p className="text-muted-foreground">{t('linkedThreats.noThreatsLinked')}</p>
        )}
        <ul className="divide-y">
          {risk.threats.map((threat) => (
            <li key={threat.id} className="flex flex-wrap items-center gap-2 py-2">
              <Link
                to={`/threat-models/${threat.threatModel}/threats/${threat.displayNumber}`}
                className="underline"
              >
                {threat.displayNumber} {threat.name}
              </Link>
              <span className="text-muted-foreground">{threat.threatModelName}</span>
              <SeverityBadge severity={threat.severity} />
              {threat.status && (
                <Badge variant="secondary">{THREAT_STATUS_LABELS[threat.status]}</Badge>
              )}
            </li>
          ))}
        </ul>
        {risk.hiddenThreats > 0 && (
          <p className="text-muted-foreground">
            {t('linkedThreats.moreInThreatModelsYouCant', { hiddenThreats: risk.hiddenThreats })}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
