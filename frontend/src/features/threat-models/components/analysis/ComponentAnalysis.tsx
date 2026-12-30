import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { CopyLinkButton } from '@/components/shared/CopyLinkButton'
import { AddCustomComponentDialog } from '@/features/dfd-editor/components/threat-analysis/AddCustomComponentDialog'
import { AnalysisTreeItem } from '@/features/dfd-editor/components/threat-analysis/ComponentTreeItem'
import {
  selectionTargetRef,
  targetTreeKey,
  threatInSelectionSubtree,
  threatMatchesSelection,
  treeKeyForSelection,
  type AnalysisSelection,
} from '@/features/dfd-editor/components/threat-analysis/analysis-selection'
import {
  buildAnalysisTree,
  initialAnalysisSelection,
  type AnalysisTree,
} from '@/features/dfd-editor/components/threat-analysis/hierarchy-utils'
import { ListState } from '@/features/organization/components/ListState'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { errorMessage } from '@/lib/error-message'
import { useBoundaries } from '../../api/boundaries'
import { useAnalysisComponents, useZones } from '../../api/components'
import { useFlows } from '../../api/flows'
import { useReorderThreats, useSuggestedThreats } from '../../api/threats'
import type { ThreatModel } from '../../types/core'
import type { Threat, ThreatAnalysis } from '../../types/threat'
import { AddControlButton } from './AddControlButton'
import { AnalysisColumn } from './AnalysisColumn'
import { DeleteComponentDialog } from './DeleteComponentDialog'
import { ThreatColumn } from './ThreatColumn'
import { ThreatControls } from './ThreatControls'
import { AddThreatDialog } from './ThreatDialog'
import { countSuggested } from './library-threats'

interface ComponentAnalysisProps {
  threatModel: ThreatModel
  analysis: ThreatAnalysis
  canEdit: boolean
  /** Where a link leads. Without one: the first place that has a threat. */
  startPlace: AnalysisSelection | null
  startThreatId: number | null
}

/** The tree comes from the threat model's own rows, not from its diagrams, so
 *  what is on no diagram is listed too. */
export function ComponentAnalysis(props: ComponentAnalysisProps) {
  const { threatModel, analysis } = props
  const threatModelId = String(threatModel.id)
  const components = useAnalysisComponents(threatModelId)
  const zones = useZones({ threatModel: threatModelId })
  const flows = useFlows({ threatModel: threatModelId })
  const boundaries = useBoundaries({ threatModel: threatModelId })

  const tree = useMemo(() => {
    if (!components.data || !zones.data || !flows.data || !boundaries.data) return null
    const drawn = new Set(
      Object.values(analysis.nodeComponentMap)
        .filter(({ isAnalysisOnly }) => !isAnalysisOnly)
        .map(({ componentId }) => componentId)
    )
    return buildAnalysisTree({
      blueprints: threatModel.blueprints ?? [],
      components: components.data.map((component) => ({
        ...component,
        isAnalysisOnly: !drawn.has(component.id),
      })),
      zones: zones.data,
      flows: flows.data,
      boundaries: boundaries.data,
      threats: analysis.threats,
    })
  }, [threatModel.blueprints, analysis, components.data, zones.data, flows.data, boundaries.data])

  if (!tree) {
    return <ListState error={components.error ?? zones.error ?? flows.error ?? boundaries.error} />
  }
  const size = [
    [components.data?.length, 'components'],
    [zones.data?.length, 'zones'],
    [flows.data?.length, 'flows'],
  ]
  return (
    <TreeAndThreats
      {...props}
      tree={tree}
      sizeText={size.map(([count, noun]) => `${count} ${noun}`).join(' · ')}
    />
  )
}

/** "on API Gateway +2" */
function placesNote(threat: Threat, tree: AnalysisTree): string | null {
  const names = threat.targets.map(
    ({ type, id, name }) => tree.byKey.get(targetTreeKey(type, id))?.label ?? name
  )
  if (names.length === 0) return null
  return i18n.t('threat-models:componentAnalysis.on', { count: names.length, names: names[0], total: names.length - 1 })
}

function TreeAndThreats({
  threatModel,
  analysis,
  canEdit,
  startPlace,
  startThreatId,
  tree,
  sizeText,
}: ComponentAnalysisProps & { tree: AnalysisTree; sizeText: string }) {
  const { t } = useTranslation(['threat-models', 'common'])
  const [picked, setPicked] = useState(() => startPlace ?? initialAnalysisSelection(tree.root))
  const [openId, setOpenId] = useState<number | null>(startThreatId)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<'threat' | 'component' | null>(null)
  const [deleting, setDeleting] = useState<{ id: number; name: string } | null>(null)
  const threatModelId = String(threatModel.id)
  const { data: suggestions } = useSuggestedThreats(threatModelId, canEdit)
  const reorder = useReorderThreats()

  // What was selected may be deleted since: then the whole system is.
  const node = tree.byKey.get(treeKeyForSelection(picked) ?? '') ?? tree.root
  const place: AnalysisSelection = node.selection ?? { kind: 'system' }
  const target = selectionTargetRef(place)
  const isSuggestible = target?.type === 'component' || target?.type === 'flow' || target === null
  const suggestedCount = isSuggestible ? countSuggested(suggestions, target ? [target] : []) : 0

  const threats = analysis.threats.filter(
    (threat) =>
      threatMatchesSelection(threat, place) || threatInSelectionSubtree(threat, place, tree.byKey)
  )
  const openThreat = threats.find(({ id }) => id === openId)

  const select = (selection: AnalysisSelection) => {
    setPicked(selection)
    setOpenId(null)
  }
  const toggle = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })

  return (
    <>
      <ResizablePanelGroup orientation="horizontal" className="rounded-md border">
        <ResizablePanel defaultSize="26%" minSize="14%">
          <AnalysisColumn
            title={t('treeAndThreats.componentsZones')}
            note={sizeText}
            action={
              canEdit && (
                <Button variant="outline" size="sm" onClick={() => setDialog('component')}>
                  <Plus className="mr-1 h-4 w-4" />
                  {t('common:component')}
                </Button>
              )
            }
          >
            <div data-testid="analysis-tree">
              <AnalysisTreeItem
                node={tree.root}
                selection={place}
                collapsedKeys={collapsed}
                onSelect={select}
                onToggleCollapsed={toggle}
                onRequestDeleteComponent={canEdit ? setDeleting : undefined}
              />
            </div>
          </AnalysisColumn>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="42%" minSize="22%">
          <AnalysisColumn
            title={t('common:threats')}
            note={
              <span className="flex flex-wrap items-center gap-x-2">
                {node.label}
                {target?.type === 'component' && (
                  <CopyLinkButton path={`/threat-models/${threatModelId}/components/${target.id}`} />
                )}
              </span>
            }
            action={
              canEdit && (
                <>
                  {suggestedCount > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {t('treeAndThreats.suggested', { suggestedCount })}
                    </span>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setDialog('threat')}>
                    <Plus className="mr-1 h-4 w-4" />
                    {t('common:threat')}
                  </Button>
                </>
              )
            }
          >
            <ThreatColumn
              // Another place, another list: what was unfolded folds again.
              key={node.key}
              threats={threats}
              elsewhereNote={(threat) =>
                threatMatchesSelection(threat, place) ? null : placesNote(threat, tree)
              }
              openId={openId}
              onOpen={setOpenId}
              canEdit={canEdit}
              onReorder={(orderedIds) =>
                reorder.mutate(
                  { orderedIds, target: target ?? undefined },
                  { onError: (error) => toast.error(errorMessage(error)) }
                )
              }
              emptyText={t('treeAndThreats.noThreatsHereYet')}
            />
            {target?.type === 'component' && (
              <div className="mt-4 border-t pt-4">
                <ExternalReferences
                  key={target.id}
                  subject={{ component: target.id }}
                  canEdit={canEdit}
                />
              </div>
            )}
          </AnalysisColumn>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="32%" minSize="20%">
          <AnalysisColumn
            title={t('common:controls')}
            note={openThreat && t('treeAndThreats.for', { displayNumber: openThreat.displayNumber })}
            action={canEdit && openThreat && <AddControlButton threat={openThreat} />}
          >
            {openThreat ? (
              <ThreatControls key={openThreat.id} threat={openThreat} canEdit={canEdit} />
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {t('treeAndThreats.selectAThreatToSeeIts')}
              </p>
            )}
          </AnalysisColumn>
        </ResizablePanel>
      </ResizablePanelGroup>

      {dialog === 'threat' && (
        <AddThreatDialog
          threatModelId={threatModelId}
          place={{
            name: node.label,
            targets: target ? [target] : [],
            wholeSystem: target === null,
          }}
          onAdded={(added) => setOpenId(added[0]?.id ?? null)}
          onClose={() => setDialog(null)}
        />
      )}
      <AddCustomComponentDialog
        open={dialog === 'component'}
        onOpenChange={(open) => !open && setDialog(null)}
        threatModelId={threatModelId}
        blueprintId={node.blueprintId}
      />
      {deleting && <DeleteComponentDialog component={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}
