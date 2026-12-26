import { useState, type ReactNode, type RefCallback } from 'react'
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
  IMPACT_LABELS,
  LIKELIHOOD_LABELS,
  countDetails,
  lacksRationale,
  valuesOf,
} from './threat-form'

function placesText(threat: Threat): string {
  if (threat.wholeSystem || threat.targets.length === 0) return 'The whole system'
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
  const setAside = !isActiveThreat(threat.triageStatus)
  return (
    <article
      data-threat-number={threat.displayNumber}
      className={cn('rounded-md border p-2 text-sm', isOpen && 'border-primary')}
    >
      <div className="flex items-start gap-2">
        {dragHandleRef && (
          <span ref={dragHandleRef} className="cursor-grab text-muted-foreground" title="Drag to reorder">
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
          {threat.flaggedAt ? 'Still relevant? A component changed type.' : 'Needs a rationale.'}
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
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'triage' | null>(null)
  const threatModelId = String(threat.threatModel)
  const scored = threat.likelihood !== null && threat.impact !== null

  return (
    <div className="mt-3 space-y-3">
      <TaxonomyBadges entries={threat.taxonomyEntries} />
      {threat.description && <p className="whitespace-pre-wrap">{threat.description}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        <Fact label="Where">{placesText(threat)}</Fact>
        <Fact label="Severity">
          <SeverityBadge severity={threat.shownSeverity} />
          {scored && (
            <span className="ml-1 text-muted-foreground">
              likelihood {LIKELIHOOD_LABELS[threat.likelihood! - 1].toLowerCase()} × impact{' '}
              {IMPACT_LABELS[threat.impact! - 1].toLowerCase()}
            </span>
          )}
        </Fact>
        <Fact label="Triage">
          {canEdit ? <TriageSelect threat={threat} /> : <TriageBadge threat={threat} />}
        </Fact>
        {threat.decisionRationale && <Fact label="Rationale">{threat.decisionRationale}</Fact>}
        {threat.requirement && (
          <Fact label="Requirement">
            <RequirementLink threat={threat} />
          </Fact>
        )}
        {threat.abuseCases.length > 0 && (
          <Fact label="From">{threat.abuseCases.map(({ name }) => name).join(', ')}</Fact>
        )}
        <Fact label="Related CVEs">
          {threat.vulnerabilities.length === 0 ? (
            <span className="text-muted-foreground">none</span>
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
                    {[entry.severity && `reported ${entry.severity}`, entry.description]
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
          A component of this threat changed type. Is it still relevant?
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialog('triage')}
            >
              Triage it
            </Button>
          )}
        </p>
      )}
      {lacksRationale(threat) && (
        <p className="flex flex-wrap items-center gap-2 text-amber-600 dark:text-amber-400">
          Needs a rationale before a version can be attested.
          {canEdit && (
            <Button variant="outline" size="sm" onClick={() => setDialog('triage')}>
              Add rationale
            </Button>
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center">
        {canEdit && (
          <>
            <Button variant="ghost" size="sm" onClick={() => setDialog('edit')}>
              <Pencil className="mr-1 h-4 w-4" />
              Edit
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDialog('delete')}>
              <Trash2 className="mr-1 h-4 w-4" />
              Delete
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
  const { requirement } = threat
  if (!requirement) return null
  const text = `${requirement.code}${requirement.isClosed ? ' (closed)' : ''}`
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
  const [open, setOpen] = useState(false)
  // The CVEs and the severity are shown above.
  const hidden = countDetails({ ...valuesOf(threat), likelihood: null, impact: null, vulnerabilities: [] })
  if (hidden === 0) return null
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex items-center gap-1 font-medium">
        <ChevronRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
        More details
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">
        <DetailFacts threat={threat} />
      </CollapsibleContent>
    </Collapsible>
  )
}

function DetailFacts({ threat }: { threat: Threat }) {
  const { data: threatModel } = useThreatModel(String(threat.threatModel))
  const { data: dataAssets = [] } = useDataAssets(String(threat.threatModel))
  const nameOf = (options: Array<{ value: string; label: string }>, value: string) =>
    options.find((option) => option.value === value)?.label
  const attacker = threat.actorPersonaName || threat.threatActorText
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
      {attacker && <Fact label="Attacker">{attacker}</Fact>}
      {threat.intent && <Fact label="Intent">{nameOf(THREAT_INTENTS, threat.intent)}</Fact>}
      {threat.accessLevel && (
        <Fact label="Access needed">{nameOf(THREAT_ACCESS_LEVELS, threat.accessLevel)}</Fact>
      )}
      {threat.impactDescription && <Fact label="Impact">{threat.impactDescription}</Fact>}
      {threat.dataAtStake.length > 0 && (
        <Fact label="Data at stake">
          {dataAssets
            .filter(({ id }) => threat.dataAtStake.includes(id))
            .map(({ name }) => name)
            .join(', ')}
        </Fact>
      )}
      {threat.businessObjectiveIds.length > 0 && threatModel && (
        <Fact label="Business objectives">
          <ObjectiveNames itemId={threatModel.portfolioItem} ids={threat.businessObjectiveIds} />
        </Fact>
      )}
      {threat.threatSources.length > 0 && (
        <Fact label="Threat sources">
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
