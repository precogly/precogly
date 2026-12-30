import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { useLocation, useNavigate } from 'react-router-dom'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  canvasElementSelection,
  targetSelection,
  threatHomeSelection,
  type AnalysisSelection,
} from '@/features/dfd-editor/components/threat-analysis/analysis-selection'
import { ListState } from '@/features/organization/components/ListState'
import { useThreatAnalysis } from '../../api/threats'
import type { ThreatModel } from '../../types/core'
import type { ThreatAnalysis } from '../../types/threat'
import { ComponentAnalysis } from './ComponentAnalysis'
import { ThreatTable } from './ThreatTable'
import { UseCaseAnalysis } from './UseCaseAnalysis'

const VIEWS = [
  { value: 'components', get label() { return i18n.t('threat-models:views.components') } },
  { value: 'use-cases', get label() { return i18n.t('threat-models:views.useCases') } },
  { value: 'table', get label() { return i18n.t('threat-models:views.table') } },
]

/** What a shared link points at. */
export type LinkedSelection = { threat: string } | { component: number } | null

export function ThreatAnalysisTab({
  threatModel,
  canEdit,
  view = 'components',
  selection,
}: {
  threatModel: ThreatModel
  canEdit: boolean
  view: string | undefined
  selection: LinkedSelection
}) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const location = useLocation()
  const threatModelId = String(threatModel.id)
  const { data: analysis, error } = useThreatAnalysis(threatModelId)

  if (!analysis) return <ListState error={error} />

  // "Analyze Threats" in the diagram editor passes what was selected there.
  const canvasElementId = (location.state as { analysisCanvasElementId?: string } | null)
    ?.analysisCanvasElementId
  const start = startingPoint(analysis, selection, canvasElementId)

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <Tabs
        value={view}
        activationMode="manual"
        onValueChange={(next) => navigate(`/threat-models/${threatModelId}/threat-analysis/${next}`)}
      >
        <TabsList>
          {VIEWS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {start.missing && (
        <p role="status" className="rounded-md border bg-muted px-3 py-2 text-sm">
          {t('threatAnalysisTab.isNoLongerInThisThreat', { missing: start.missing })}
        </p>
      )}
      <div className="min-h-0 flex-1">
        {view === 'use-cases' ? (
          <UseCaseAnalysis
            threatModelId={threatModelId}
            threats={analysis.threats}
            canEdit={canEdit}
          />
        ) : view === 'table' ? (
          <ThreatTable
            threats={analysis.threats}
            onOpen={(threat) =>
              navigate(`/threat-models/${threatModelId}/threats/${threat.displayNumber}`)
            }
          />
        ) : (
          <ComponentAnalysis
            // Another link, another starting point.
            key={JSON.stringify([selection, canvasElementId])}
            threatModel={threatModel}
            analysis={analysis}
            canEdit={canEdit}
            startPlace={start.place}
            startThreatId={start.threatId}
          />
        )}
      </div>
    </div>
  )
}

function startingPoint(
  analysis: ThreatAnalysis,
  selection: LinkedSelection,
  canvasElementId: string | undefined
): { place: AnalysisSelection | null; threatId: number | null; missing?: string } {
  const nowhere = { place: null, threatId: null }
  if (selection && 'threat' in selection) {
    const threat = analysis.threats.find(
      ({ displayNumber }) => displayNumber.toLowerCase() === selection.threat.toLowerCase()
    )
    if (!threat) return { ...nowhere, missing: selection.threat }
    return { place: threatHomeSelection(threat), threatId: threat.id }
  }
  if (selection) {
    const isThere = Object.values(analysis.nodeComponentMap).some(
      ({ componentId }) => componentId === selection.component
    )
    if (!isThere) return { ...nowhere, missing: i18n.t('threat-models:threatAnalysisTab.thisComponent') }
    return { place: targetSelection('component', selection.component), threatId: null }
  }
  if (canvasElementId) {
    return { place: canvasElementSelection(canvasElementId, analysis), threatId: null }
  }
  return nowhere
}
