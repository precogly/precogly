import { useState, type ReactNode, type RefCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { GripVertical, Trash2 } from 'lucide-react'
import { CardIconButton, DetailsButton } from '@/components/shared/CardButtons'
import { TaxonomyBadges } from '@/components/shared/TaxonomyBadges'
import { Button } from '@/components/ui/button'
import { NumberBadge } from '@/features/dfd-editor/components/threat-analysis/NumberBadge'
import { ThreatStatusBadge } from '@/features/dfd-editor/components/threat-analysis/ThreatStatusBadge'
import { cn } from '@/lib/utils'
import { isActiveThreat } from '@/types/triage'
import type { Threat } from '../../types/threat'
import { CardSeverity } from './CardSeverity'
import { DeleteThreatDialog } from './DeleteThreatDialog'
import { ThreatDetails } from './ThreatDetails'
import { RequirementLink, TriageBadge } from './ThreatFacts'
import { TriageDialog, TriageSelect } from './TriageSelect'
import { exposedBecause } from './exposed-because'
import { lacksRationale } from './threat-form'
import { placesOf } from './threat-table'

/** One threat: its number, name and status, and the rest once it is open. */
export function ThreatCard({
  threat,
  canEdit,
  isOpen,
  onOpen,
  placeNote,
  isAtPlace = false,
  dragHandleRef,
  action,
}: {
  threat: Threat
  canEdit: boolean
  isOpen: boolean
  onOpen: () => void
  /** "on API Gateway", when the card shows under a place above its own. */
  placeNote?: string | null
  /** The list is that of one place, so only its other places are news. */
  isAtPlace?: boolean
  dragHandleRef?: RefCallback<HTMLElement>
  action?: ReactNode
}) {
  const { t } = useTranslation('threat-models')
  const setAside = !isActiveThreat(threat.triageStatus)
  return (
    <article
      data-threat-number={threat.displayNumber}
      className={cn('rounded-md p-2 text-sm', isOpen ? 'bg-muted' : 'hover:bg-muted/50')}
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
      {isOpen && (
        <OpenThreat
          threat={threat}
          canEdit={canEdit}
          showsPlace={!isAtPlace || threat.targets.length > 1}
        />
      )}
    </article>
  )
}

function OpenThreat({
  threat,
  canEdit,
  showsPlace,
}: {
  threat: Threat
  canEdit: boolean
  showsPlace: boolean
}) {
  const { t } = useTranslation(['threat-models', 'common'])
  const whyExposed = exposedBecause(threat)
  const [dialog, setDialog] = useState<'details' | 'delete' | 'triage' | null>(null)

  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {canEdit ? <TriageSelect threat={threat} /> : <TriageBadge threat={threat} />}
        <CardSeverity threat={threat} canEdit={canEdit} />
        <TaxonomyBadges entries={threat.taxonomyEntries} maxVisible={2} size="sm" />
        {whyExposed && <span className="text-xs text-muted-foreground">{whyExposed}</span>}
        <span className="ml-auto flex items-center">
          <DetailsButton onClick={() => setDialog('details')} />
          {canEdit && (
            <CardIconButton label={t('common:delete')} onClick={() => setDialog('delete')}>
              <Trash2 />
            </CardIconButton>
          )}
        </span>
      </div>
      {threat.description && (
        <p className="line-clamp-2 text-xs text-muted-foreground">{threat.description}</p>
      )}
      {threat.decisionRationale && (
        <p className="line-clamp-2 text-xs text-muted-foreground">
          {t('openThreat.rationaleIs', { rationale: threat.decisionRationale })}
        </p>
      )}
      <Origins threat={threat} showsPlace={showsPlace} />

      {threat.flaggedAt && (
        <Warning
          text={t('openThreat.aComponentOfThisThreatChanged')}
          action={t('openThreat.triageIt')}
          onAct={canEdit ? () => setDialog('triage') : undefined}
        />
      )}
      {lacksRationale(threat) && (
        <Warning
          text={t('openThreat.needsARationaleBeforeAVersion')}
          action={t('openThreat.addRationale')}
          onAct={canEdit ? () => setDialog('triage') : undefined}
        />
      )}

      {dialog === 'details' && (
        <ThreatDetails threat={threat} canEdit={canEdit} onClose={() => setDialog(null)} />
      )}
      {dialog === 'delete' && <DeleteThreatDialog threat={threat} onClose={() => setDialog(null)} />}
      {dialog === 'triage' && (
        <TriageDialog threat={threat} status={threat.triageStatus} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}

/** Where the threat is, the abuse cases it came from and its requirement. */
function Origins({ threat, showsPlace }: { threat: Threat; showsPlace: boolean }) {
  const { t } = useTranslation('threat-models')
  if (!showsPlace && threat.abuseCases.length === 0 && !threat.requirement) return null
  return (
    <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
      {showsPlace && <span>{t('openThreat.on', { places: placesOf(threat) })}</span>}
      {threat.abuseCases.length > 0 && (
        <span>
          {t('openThreat.fromAbuseCases', { names: threat.abuseCases.map(({ name }) => name).join(', ') })}
        </span>
      )}
      {threat.requirement && (
        <span>
          {t('openThreat.requirement')} <RequirementLink threat={threat} />
        </span>
      )}
    </div>
  )
}

function Warning({ text, action, onAct }: { text: string; action: string; onAct?: () => void }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
      {text}
      {onAct && (
        <Button variant="outline" size="sm" className="h-6 px-2 text-xs" onClick={onAct}>
          {action}
        </Button>
      )}
    </p>
  )
}
