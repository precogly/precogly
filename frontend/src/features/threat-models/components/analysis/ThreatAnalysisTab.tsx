import { useState } from 'react'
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
import { placeOf, chosenUseCase, type KeptSelection } from './kept-selection'

const VIEWS = [
  { value: 'components', get label() { return i18n.t('threat-models:views.components') } },
  { value: 'use-cases', get label() { return i18n.t('threat-models:views.useCases') } },
  { value: 'table', get label() { return i18n.t('threat-models:views.table') } },
]

/** What a shared link points at. */
export type LinkedSelection = { threat: string } | { component: number } | null

interface ThreatAnalysisTabProps {
  threatModel: ThreatModel
  canEdit: boolean
  view: string | undefined
  selection: LinkedSelection
}

export function ThreatAnalysisTab(props: ThreatAnalysisTabProps) {
  const threatModelId = String(props.threatModel.id)
  const { data: analysis, error } = useThreatAnalysis(threatModelId)
  if (!analysis) return <ListState error={error} />
  return <AnalysisViews key={threatModelId} {...props} analysis={analysis} />
}

function AnalysisViews({
  threatModel,
  canEdit,
  view = 'components',
  selection,
  analysis,
}: ThreatAnalysisTabProps & { analysis: ThreatAnalysis }) {
  const { t } = useTranslation('threat-models')
  const navigate = useNavigate()
  const location = useLocation()
  const threatModelId = String(threatModel.id)

  // "Analyze Threats" in the diagram editor passes what was selected there.
  const canvasElementId = (location.state as { analysisCanvasElementId?: string } | null)
    ?.analysisCanvasElementId
  const start = startingPoint(analysis, selection, canvasElementId)
  // Following a link starts anew, also the same link again. The tabs of the
  // views are no such link, and keep what is selected.
  const link = selection || canvasElementId ? location.key : null
  const [followed, setFollowed] = useState(link)
  const [kept, setKept] = useState<KeptSelection>({ ...start, useCase: null })
  if (link !== null && link !== followed) {
    setFollowed(link)
    setKept({ ...start, useCase: null })
  }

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
            selection={chosenUseCase(kept, analysis.threats)}
            openId={kept.threatId}
            onSelect={(useCase, threatId) =>
              setKept({ useCase, threatId, place: threatId === null ? kept.place : null })
            }
          />
        ) : view === 'table' ? (
          <ThreatTable
            threats={analysis.threats}
            openId={kept.threatId}
            onOpen={(threat) =>
              navigate(`/threat-models/${threatModelId}/threats/${threat.displayNumber}`)
            }
          />
        ) : (
          <ComponentAnalysis
            key={followed}
            threatModel={threatModel}
            analysis={analysis}
            canEdit={canEdit}
            place={placeOf(kept, analysis.threats)}
            openId={kept.threatId}
            onSelect={(place, threatId) => setKept({ ...kept, place, threatId })}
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
