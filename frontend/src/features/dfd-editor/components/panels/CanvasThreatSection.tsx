import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Plus, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useSuggestedThreats, useThreatAnalysis } from '@/features/threat-models/api/threats'
import { AddControlButton } from '@/features/threat-models/components/analysis/AddControlButton'
import { ThreatCard } from '@/features/threat-models/components/analysis/ThreatCard'
import { ThreatControls } from '@/features/threat-models/components/analysis/ThreatControls'
import { AddThreatDialog } from '@/features/threat-models/components/analysis/ThreatDialog'
import { countSuggested } from '@/features/threat-models/components/analysis/library-threats'
import type { TargetRef, Threat } from '@/features/threat-models/types/threat'
import { cn } from '@/lib/utils'
import { isActiveThreat } from '@/types/triage'
import { threatsOn } from '../../lib/canvas-threats'

/** The threats of the selected shape, with the same cards and the same form as
 *  Threat Analysis. */
export function CanvasThreatSection({
  threatModelId,
  target,
  targetName,
  canEdit,
}: {
  threatModelId: string
  /** Null until the diagram has been saved with this shape. */
  target: TargetRef | null
  targetName: string
  canEdit: boolean
}) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const [isOpen, setIsOpen] = useState(true)
  const [showSetAside, setShowSetAside] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const { data: analysis } = useThreatAnalysis(threatModelId)
  const { data: suggestions } = useSuggestedThreats(threatModelId, canEdit)

  const threats = target ? threatsOn(target, analysis?.threats) : []
  const active = threats.filter(({ triageStatus }) => isActiveThreat(triageStatus))
  const setAside = threats.filter(({ triageStatus }) => !isActiveThreat(triageStatus))
  const suggestedCount = target ? countSuggested(suggestions, [target]) : 0

  const card = (threat: Threat) => (
    <div key={threat.id}>
      <ThreatCard
        threat={threat}
        canEdit={canEdit}
        isAtPlace
        isOpen={threat.id === openId}
        onOpen={() => setOpenId(threat.id === openId ? null : threat.id)}
      />
      {threat.id === openId && (
        <div className="mt-2 border-l pl-3">
          <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
            <h4 className="text-sm font-medium">{t('common:controls')}</h4>
            {canEdit && <AddControlButton threat={threat} />}
          </div>
          <ThreatControls threat={threat} canEdit={canEdit} />
        </div>
      )}
    </div>
  )

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen} className="space-y-2">
      <CollapsibleTrigger className="flex w-full items-center gap-2 text-sm font-medium">
        <ChevronRight className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-90')} />
        <ShieldAlert className="h-4 w-4" />
        {t('common:threats')}
        {active.length > 0 && <span className="text-muted-foreground">{active.length}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2">
        {!target ? (
          <p className="text-sm text-muted-foreground">{t('canvasThreatSection.saveTheDiagramToAddThreats')}</p>
        ) : (
          <>
            {active.map(card)}
            {setAside.length > 0 && (
              <button
                type="button"
                className="text-xs text-muted-foreground hover:underline"
                onClick={() => setShowSetAside(!showSetAside)}
              >
                {showSetAside
                  ? t('canvasThreatSection.hideSetAside', { count: setAside.length })
                  : t('canvasThreatSection.showSetAside', { count: setAside.length })}
              </button>
            )}
            {showSetAside && setAside.map(card)}
            {threats.length === 0 && !canEdit && (
              <p className="text-sm text-muted-foreground">{t('canvasThreatSection.noThreatsHere')}</p>
            )}
            {canEdit && (
              <Button variant="outline" size="sm" className="w-full" onClick={() => setAdding(true)}>
                <Plus className="mr-1 h-4 w-4" />
                {t('common:threat')}
                {suggestedCount > 0 && (
                  <span className="ml-2 text-muted-foreground">{t('canvasThreatSection.suggested', { suggestedCount })}</span>
                )}
              </Button>
            )}
          </>
        )}
      </CollapsibleContent>
      {adding && target && (
        <AddThreatDialog
          threatModelId={threatModelId}
          place={{ name: targetName, targets: [target] }}
          onAdded={(added) => setOpenId(added[0]?.id ?? null)}
          onClose={() => setAdding(false)}
        />
      )}
    </Collapsible>
  )
}
