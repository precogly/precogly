import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { TaxonomyBadges } from '@/components/shared/TaxonomyBadges'
import { Badge } from '@/components/ui/badge'
import { useBusinessObjectives } from '@/features/portfolio/api/business-objectives'
import { THREAT_ACCESS_LEVELS, THREAT_INTENTS } from '@/types/domain'
import { TRIAGE_STATUSES } from '@/types/triage'
import { useDataAssets } from '../../api/data-assets'
import { useThreatModel } from '../../api/threat-models'
import type { Threat } from '../../types/threat'
import { impactLabels, likelihoodLabels } from './threat-form'
import { placesOf } from './threat-table'

/** What the form says, for who can't edit. */
export function ThreatFacts({ threat }: { threat: Threat }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const scored = threat.likelihood !== null && threat.impact !== null
  return (
    <>
      <TaxonomyBadges entries={threat.taxonomyEntries} />
      {threat.description && <p className="whitespace-pre-wrap">{threat.description}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <Fact label={t('openThreat.where')}>{placesOf(threat)}</Fact>
        <Fact label={t('common:severity')}>
          <SeverityBadge severity={threat.shownSeverity} />
          {scored && (
            <span className="ml-1 text-muted-foreground">
              {t('openThreat.likelihoodImpact', { likelihood: likelihoodLabels()[threat.likelihood! - 1].toLowerCase(), impact: impactLabels()[threat.impact! - 1].toLowerCase() })}
            </span>
          )}
        </Fact>
        <Fact label={t('openThreat.triage')}>
          <TriageBadge threat={threat} />
        </Fact>
        {threat.decisionRationale && <Fact label={t('openThreat.rationale')}>{threat.decisionRationale}</Fact>}
        {threat.requirement && (
          <Fact label={t('openThreat.requirement')}>
            <RequirementLink threat={threat} />
          </Fact>
        )}
        {threat.abuseCases.length > 0 && (
          <Fact label={t('openThreat.from')}>{threat.abuseCases.map(({ name }) => name).join(', ')}</Fact>
        )}
        {threat.vulnerabilities.length > 0 && (
          <Fact label={t('openThreat.relatedCvEs')}>
            <ul>
              {threat.vulnerabilities.map((entry) => (
                <li key={entry.vulnerabilityId}>
                  {/^https?:\/\//i.test(entry.url) ? (
                    <a href={entry.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                      {entry.vulnerabilityId}
                    </a>
                  ) : (
                    entry.vulnerabilityId
                  )}{' '}
                  <span className="text-muted-foreground">
                    {[entry.severity && t('openThreat.reported', { severity: entry.severity }), entry.description]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </Fact>
        )}
      </dl>
    </>
  )
}

export function TriageBadge({ threat }: { threat: Threat }) {
  return (
    <Badge variant="secondary" className="shrink-0 border-foreground/10">
      {TRIAGE_STATUSES.find(({ value }) => value === threat.triageStatus)?.label}
    </Badge>
  )
}

export function RequirementLink({ threat }: { threat: Threat }) {
  const { data: threatModel } = useThreatModel(String(threat.threatModel))
  const { t } = useTranslation('threat-models')
  const { requirement } = threat
  if (!requirement) return null
  const text = requirement.isClosed
    ? t('requirementLink.closed', { code: requirement.code })
    : requirement.code
  if (!threatModel) return <>{text}</>
  return (
    <Link
      to={`/items/${threatModel.portfolioItem}/requirements/${requirement.id}`}
      className="text-primary hover:underline"
    >
      {text}
    </Link>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}

/** The optional details. For who can edit they are in the form. */
export function DetailFacts({ threat }: { threat: Threat }) {
  const { t } = useTranslation('threat-models')
  const { data: threatModel } = useThreatModel(String(threat.threatModel))
  const { data: dataAssets = [] } = useDataAssets(String(threat.threatModel))
  const nameOf = (options: Array<{ value: string; label: string }>, value: string) =>
    options.find((option) => option.value === value)?.label
  const attacker = threat.actorPersonaName || threat.threatActorText
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
      {attacker && <Fact label={t('detailFacts.attacker')}>{attacker}</Fact>}
      {threat.intent && <Fact label={t('detailFacts.intent')}>{nameOf(THREAT_INTENTS, threat.intent)}</Fact>}
      {threat.accessLevel && (
        <Fact label={t('detailFacts.accessNeeded')}>{nameOf(THREAT_ACCESS_LEVELS, threat.accessLevel)}</Fact>
      )}
      {threat.impactDescription && <Fact label={t('detailFacts.impact')}>{threat.impactDescription}</Fact>}
      {threat.dataAtStake.length > 0 && (
        <Fact label={t('detailFacts.dataAtStake')}>
          {dataAssets
            .filter(({ id }) => threat.dataAtStake.includes(id))
            .map(({ name }) => name)
            .join(', ')}
        </Fact>
      )}
      {threat.businessObjectiveIds.length > 0 && threatModel && (
        <Fact label={t('detailFacts.businessObjectives')}>
          <ObjectiveNames itemId={threatModel.portfolioItem} ids={threat.businessObjectiveIds} />
        </Fact>
      )}
      {threat.threatSources.length > 0 && (
        <Fact label={t('detailFacts.threatSources')}>
          {threat.threatSources.map(({ name }) => name).join(', ')}
        </Fact>
      )}
    </dl>
  )
}

function ObjectiveNames({ itemId, ids }: { itemId: number; ids: number[] }) {
  const { data: objectives = [] } = useBusinessObjectives(itemId)
  return (
    <>
      {objectives
        .filter(({ id }) => ids.includes(id))
        .map(({ name }) => name)
        .join(', ')}
    </>
  )
}
