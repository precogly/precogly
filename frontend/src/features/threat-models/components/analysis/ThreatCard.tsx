import { useState, type ReactNode, type RefCallback } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { ChevronRight, GripVertical, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { SeverityBadge } from '@/components/shared/StatusBadges'
import { TaxonomyBadges } from '@/components/shared/TaxonomyBadges'
import { NumberBadge } from '@/features/dfd-editor/components/threat-analysis/NumberBadge'
import { ThreatStatusBadge } from '@/features/dfd-editor/components/threat-analysis/ThreatStatusBadge'
import { useBusinessObjectives } from '@/features/portfolio/api/business-objectives'
import { cn } from '@/lib/utils'
import { THREAT_ACCESS_LEVELS, THREAT_INTENTS } from '@/types/domain'
import { TRIAGE_STATUSES, TRIAGE_STATUS_COLORS, isActiveThreat } from '@/types/triage'
import { useDataAssets } from '../../api/data-assets'
import { useThreatModel } from '../../api/threat-models'
import type { Threat } from '../../types/threat'
import { DeleteThreatDialog } from './DeleteThreatDialog'
import { EditThreatDialog } from './ThreatDialog'
import { TriageDialog, TriageSelect } from './TriageSelect'
import {
  impactLabels,
  likelihoodLabels,
  countDetails,
  lacksRationale,
  valuesOf,
} from './threat-form'

function placesText(threat: Threat): string {
  if (threat.wholeSystem || threat.targets.length === 0) return i18n.t('threat-models:threatCard.theWholeSystem')
  return threat.targets.map((target) => target.name ?? target.type).join(', ')
}

/** One threat: its number, name and status, and the rest once it is open. */
export function ThreatCard({
  threat,
  canEdit,
  isOpen,
  onOpen,
  placeNote,
  dragHandleRef,
  action,
}: {
  threat: Threat
  canEdit: boolean
  isOpen: boolean
  onOpen: () => void
  /** "on API Gateway", when the card shows under a place above its own. */
  placeNote?: string | null
  dragHandleRef?: RefCallback<HTMLElement>
  action?: ReactNode
}) {
  const { t } = useTranslation('threat-models')
  const setAside = !isActiveThreat(threat.triageStatus)
  return (
    <article
      data-threat-number={threat.displayNumber}
      className={cn('rounded-md border p-2 text-sm', isOpen && 'border-primary')}
    >
      <div className="flex items-start gap-2">
        {dragHandleRef && (
          <span ref={dragHandleRef} className="cursor-grab text-muted-foreground" title={t('threatCard.dragToReorder')}>
            <GripVertical className="h-4 w-4" />
          </span>
        )}
        <button
          type="button"
          aria-expanded={isOpen}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
          onClick={onOpen}
        >
          <NumberBadge number={threat.displayNumber} />
          <span className={cn('min-w-0 flex-1 font-medium', setAside && 'text-muted-foreground')}>
            {threat.name}
            {placeNote && (
              <span className="ml-1 text-xs font-normal text-muted-foreground">{placeNote}</span>
            )}
          </span>
        </button>
        {threat.status ? (
          <ThreatStatusBadge status={threat.status} />
        ) : (
          <TriageBadge threat={threat} />
        )}
        {action}
      </div>
      {(threat.flaggedAt || lacksRationale(threat)) && !isOpen && (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
          {threat.flaggedAt ? t('threatCard.stillRelevantAComponentChangedType') : t('threatCard.needsARationale')}
        </p>
      )}
      {isOpen && <OpenThreat threat={threat} canEdit={canEdit} />}
    </article>
  )
}

function TriageBadge({ threat }: { threat: Threat }) {
  return (
    <Badge
      variant="outline"
      className={cn('shrink-0 border-transparent', TRIAGE_STATUS_COLORS[threat.triageStatus])}
    >
      {TRIAGE_STATUSES.find(({ value }) => value === threat.triageStatus)?.label}
    </Badge>
  )
}

function OpenThreat({ threat, canEdit }: { threat: Threat; canEdit: boolean }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'triage' | null>(null)
  const threatModelId = String(threat.threatModel)
  const scored = threat.likelihood !== null && threat.impact !== null

  return (
    <div className="mt-3 space-y-3">
      <TaxonomyBadges entries={threat.taxonomyEntries} />
      {threat.description && <p className="whitespace-pre-wrap">{threat.description}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <Fact label={t('openThreat.where')}>{placesText(threat)}</Fact>
        <Fact label={t('common:severity')}>
          <SeverityBadge severity={threat.shownSeverity} />
          {scored && (
            <span className="ml-1 text-muted-foreground">
              {t('openThreat.likelihoodImpact', { likelihood: likelihoodLabels()[threat.likelihood! - 1].toLowerCase(), impact: impactLabels()[threat.impact! - 1].toLowerCase() })}
            </span>
          )}
        </Fact>
        <Fact label={t('openThreat.triage')}>
          {canEdit ? <TriageSelect threat={threat} /> : <TriageBadge threat={threat} />}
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
        <Fact label={t('openThreat.relatedCvEs')}>
          {threat.vulnerabilities.length === 0 ? (
            <span className="text-muted-foreground">{t('openThreat.none')}</span>
          ) : (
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
          )}
        </Fact>
      </dl>

      <MoreDetails threat={threat} />

      {threat.flaggedAt && (
        <p className="flex flex-wrap items-center gap-2 text-amber-600 dark:text-amber-400">
          {t('openThreat.aComponentOfThisThreatChanged')}
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialog('triage')}
            >
              {t('openThreat.triageIt')}
            </Button>
          )}
        </p>
      )}
      {lacksRationale(threat) && (
        <p className="flex flex-wrap items-center gap-2 text-amber-600 dark:text-amber-400">
          {t('openThreat.needsARationaleBeforeAVersion')}
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setDialog('triage')}>
              {t('openThreat.addRationale')}
            </Button>
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center">
        {canEdit && (
          <>
            <Button variant="ghost" size="sm" onClick={() => setDialog('edit')}>
              <Pencil className="mr-1 h-4 w-4" />
              {t('common:edit')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDialog('delete')}>
              <Trash2 className="mr-1 h-4 w-4" />
              {t('common:delete')}
            </Button>
          </>
        )}
        <CopyLinkButton path={`/threat-models/${threatModelId}/threats/${threat.displayNumber}`} />
      </div>

      {dialog === 'edit' && (
        <EditThreatDialog
          threatModelId={threatModelId}
          threat={threat}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'delete' && <DeleteThreatDialog threat={threat} onClose={() => setDialog(null)} />}
      {dialog === 'triage' && (
        <TriageDialog threat={threat} status={threat.triageStatus} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

function RequirementLink({ threat }: { threat: Threat }) {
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

/** Shown only when there is something in it. */
function MoreDetails({ threat }: { threat: Threat }) {
  const { t } = useTranslation('threat-models')
  const [open, setOpen] = useState(false)
  // The CVEs and the severity are shown above.
  const hidden = countDetails({ ...valuesOf(threat), likelihood: null, impact: null, vulnerabilities: [] })
  if (hidden === 0) return null
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-1 font-medium">
        <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
        {t('moreDetails.moreDetails')}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        <DetailFacts threat={threat} />
      </CollapsibleContent>
    </Collapsible>
  )
}

function DetailFacts({ threat }: { threat: Threat }) {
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
