import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { useReactFlow } from '@xyflow/react'
import { X, Trash2, Cog, Database, User, Server, Shield, Box, Table, ShieldCheck, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SuggestionCombobox } from '@/features/dfd-editor/components/suggestion-combobox'
import { COMPONENT_KINDS, ZONE_TYPES, type ComponentKind, type ZoneType } from '@/types/domain'
import { getComponentKind, getZoneType } from '@/features/dfd-editor/lib/canvas-defaults'
import { NEW_ZONE_TRUST_LEVEL, getTrustLevel, zoneTypeHasTrustLevel } from '@/features/dfd-editor/lib/zone-trust-level'
import type {
  DiagramNode,
  DiagramNodeType,
  DataSensitivity,
  StickyNoteTextSize,
} from '@/features/dfd-editor/types'
import { useGuestEditor } from '../context/GuestEditorContext'
import {
  DATA_SENSITIVITY_CONFIG,
  ZONE_COLOR_OPTIONS,
  getZoneColorConfig,
  MAX_PROCESS_HIERARCHY_DEPTH,
  getProcessAncestorDepth,
  getProcessDescendantDepth,
} from '@/features/dfd-editor/types'
import type { TableNodeData } from '@/features/dfd-editor/types'
import { TableSizeFields } from '@/features/dfd-editor/components/panels/TableSizeFields'

interface GuestNodeEditPanelProps {
  node: DiagramNode
  onClose: () => void
  renderExtra?: React.ReactNode
}

const nodeTypeConfig: Record<
  DiagramNodeType,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  process: { get label() { return i18n.t('guest-editor:nodeTypeConfig.process') }, icon: Cog, color: 'text-blue-600 dark:text-blue-400' },
  datastore: { get label() { return i18n.t('guest-editor:nodeTypeConfig.datastore') }, icon: Database, color: 'text-purple-600 dark:text-purple-400' },
  humanActor: { get label() { return i18n.t('guest-editor:nodeTypeConfig.humanActor') }, icon: User, color: 'text-green-600 dark:text-green-400' },
  systemActor: { get label() { return i18n.t('guest-editor:nodeTypeConfig.systemActor') }, icon: Server, color: 'text-slate-600 dark:text-slate-400' },
  trustZone: { get label() { return i18n.t('guest-editor:nodeTypeConfig.trustZone') }, icon: Shield, color: 'text-orange-600 dark:text-orange-400' },
  systemScope: { get label() { return i18n.t('guest-editor:nodeTypeConfig.systemScope') }, icon: Box, color: 'text-gray-600 dark:text-gray-400' },
  stickyNote: { get label() { return i18n.t('guest-editor:nodeTypeConfig.stickyNote') }, icon: Box, color: 'text-amber-700 dark:text-amber-300' },
  table: { get label() { return i18n.t('guest-editor:nodeTypeConfig.table') }, icon: Table, color: 'text-sky-700 dark:text-sky-300' },
}

export const GuestNodeEditPanel = memo(function GuestNodeEditPanel({
  node,
  onClose,
  renderExtra,
}: GuestNodeEditPanelProps) {
  const { t } = useTranslation(['guest-editor', 'common'])
  const { setNodes, getNodes, getEdges, setEdges } = useReactFlow()
  const guestEditor = useGuestEditor()

  const typeConfig = nodeTypeConfig[node.type as DiagramNodeType]
  const Icon = typeConfig?.icon || Cog

  // Find parent node if exists
  const parentNode = node.parentId
    ? (getNodes() as DiagramNode[]).find((n) => n.id === node.parentId)
    : null

  const updateNodeData = (updates: Partial<DiagramNode['data']>) => {
    setNodes((nodes) =>
      nodes.map((n) =>
        n.id === node.id ? { ...n, data: { ...n.data, ...updates } } : n
      )
    )
  }

  const handleDelete = () => {
    const nodes = getNodes() as DiagramNode[]
    const edges = getEdges()

    // Threats and countermeasures live outside React Flow's node state. The
    // deletion rule (H9) runs for this node and its connected edges before
    // the canvas items go.
    guestEditor?.removeDiagramElements([
      node.id,
      ...edges
        .filter((edge) => edge.source === node.id || edge.target === node.id)
        .map((edge) => edge.id),
    ])

    // For container nodes (boundaries or process containers), convert children to root nodes
    const hasChildren = nodes.some((n) => n.parentId === node.id)
    if (node.type === 'trustZone' || node.type === 'systemScope' || hasChildren) {
      const boundaryPos = node.position
      const updatedNodes = nodes
        .filter((n) => n.id !== node.id)
        .map((n) => {
          if (n.parentId === node.id) {
            return {
              ...n,
              parentId: undefined,
              position: {
                x: n.position.x + boundaryPos.x,
                y: n.position.y + boundaryPos.y,
              },
            }
          }
          return n
        })
      setNodes(updatedNodes)
    } else {
      setNodes((nodes) => nodes.filter((n) => n.id !== node.id))
    }

    // Remove connected edges
    setEdges((currentEdges) =>
      currentEdges.filter((e) => e.source !== node.id && e.target !== node.id)
    )

    onClose()
  }

  return (
    <div className="w-80 bg-background border-l h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-2">
          <Icon className={`h-5 w-5 ${typeConfig?.color}`} />
          <span className="font-medium">{typeConfig?.label || t('guestNodeEditPanel.node')}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Common fields */}
        {node.type === 'stickyNote' ? (
          <div className="space-y-2">
            <Label htmlFor="node-label">{t('guestNodeEditPanel.message')}</Label>
            <Textarea
              id="node-label"
              value={node.data.label || ''}
              onChange={(e) => updateNodeData({ label: e.target.value })}
              placeholder={t('guestNodeEditPanel.enterNoteText')}
              rows={3}
            />
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="node-label">{t('common:name')}</Label>
              <Input
                id="node-label"
                value={node.data.label || ''}
                onChange={(e) => updateNodeData({ label: e.target.value })}
                placeholder={node.type === 'trustZone' ? t('guestNodeEditPanel.eGProductionVpcDmz') : t('guestNodeEditPanel.enterName')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-description">{t('common:description')}</Label>
              <Textarea
                id="node-description"
                value={node.data.description || ''}
                onChange={(e) => updateNodeData({ description: e.target.value })}
                placeholder={t('guestNodeEditPanel.enterDescription')}
                rows={3}
              />
            </div>
          </>
        )}

        <Separator />

        {node.type === 'stickyNote' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.noteColor')}</Label>
              <Select value={(node.data as { noteColor?: string }).noteColor || 'yellow'} onValueChange={(value) => updateNodeData({ noteColor: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="yellow">{t('guestNodeEditPanel.yellow')}</SelectItem>
                  <SelectItem value="blue">{t('guestNodeEditPanel.blue')}</SelectItem>
                  <SelectItem value="green">{t('guestNodeEditPanel.green')}</SelectItem>
                  <SelectItem value="pink">{t('guestNodeEditPanel.pink')}</SelectItem>
                  <SelectItem value="orange">{t('guestNodeEditPanel.orange')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.textSize')}</Label>
              <Select
                value={(node.data as { textSize?: StickyNoteTextSize }).textSize || 'medium'}
                onValueChange={(value) => updateNodeData({ textSize: value as StickyNoteTextSize })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="small">{t('guestNodeEditPanel.small')}</SelectItem>
                  <SelectItem value="medium">{t('guestNodeEditPanel.medium')}</SelectItem>
                  <SelectItem value="large">{t('guestNodeEditPanel.large')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!(node.data as { bold?: boolean }).bold} onCheckedChange={(checked) => updateNodeData({ bold: checked === true })} />{t('guestNodeEditPanel.boldText')}</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!(node.data as { italic?: boolean }).italic} onCheckedChange={(checked) => updateNodeData({ italic: checked === true })} />{t('guestNodeEditPanel.italicText')}</label>
          </div>
        )}

        {node.type === 'table' && (
          <TableSizeFields
            data={node.data as unknown as TableNodeData}
            updateNodeData={updateNodeData}
          />
        )}

        {/* Process / Datastore fields */}
        {(node.type === 'process' || node.type === 'datastore') && (
          <>
            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.technology')}</Label>
              <Input
                value={(node.data as { technology?: string }).technology || ''}
                onChange={(e) => updateNodeData({ technology: e.target.value })}
                placeholder={
                  node.type === 'datastore'
                    ? t('guestNodeEditPanel.eGPostgreSqlRedis')
                    : t('guestNodeEditPanel.eGNodeJsPython')
                }
              />
            </div>

            {node.type === 'datastore' && (
              <div className="space-y-2">
                <Label htmlFor="node-storeType">{t('guestNodeEditPanel.storeType')}</Label>
                <Select
                  value={(node.data as { dataStoreType?: string }).dataStoreType || ''}
                  onValueChange={(value) => updateNodeData({ dataStoreType: value })}
                >
                  <SelectTrigger id="node-storeType">
                    <SelectValue placeholder={t('guestNodeEditPanel.selectStoreType')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sql">{t('guestNodeEditPanel.sql')}</SelectItem>
                    <SelectItem value="key_value">{t('guestNodeEditPanel.keyValue')}</SelectItem>
                    <SelectItem value="document">{t('guestNodeEditPanel.document')}</SelectItem>
                    <SelectItem value="object">{t('guestNodeEditPanel.object')}</SelectItem>
                    <SelectItem value="graph">{t('guestNodeEditPanel.graph')}</SelectItem>
                    <SelectItem value="time_series">{t('guestNodeEditPanel.timeSeries')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="node-sensitivity">{t('guestNodeEditPanel.dataSensitivity')}</Label>
              <Select
                value={(node.data as { dataSensitivity?: DataSensitivity }).dataSensitivity || ''}
                onValueChange={(value) =>
                  updateNodeData({ dataSensitivity: value as DataSensitivity })
                }
              >
                <SelectTrigger id="node-sensitivity">
                  <SelectValue placeholder={t('guestNodeEditPanel.selectSensitivity')} />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DATA_SENSITIVITY_CONFIG).map(([key, config]) => (
                    <SelectItem key={key} value={key}>
                      <div className="flex items-center gap-2">
                        <div
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: config.color }}
                        />
                        {config.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Parent Process - only for process nodes */}
            {node.type === 'process' && (
              <div className="space-y-2">
                <Label htmlFor="node-parent-process">{t('guestNodeEditPanel.parentProcess')}</Label>
                <Select
                  value={(() => {
                    if (!node.parentId) return 'none'
                    const parent = (getNodes() as DiagramNode[]).find(
                      (n) => n.id === node.parentId
                    )
                    return parent?.type === 'process' ? node.parentId : 'none'
                  })()}
                  onValueChange={(value) => {
                    const newParentId = value === 'none' ? undefined : value
                    const allNodes = getNodes() as DiagramNode[]
                    const nodesMap = new Map(allNodes.map((n) => [n.id, n]))

                    // Calculate absolute position by walking parentId chain
                    const getAbsPos = (nodeId: string) => {
                      const n = nodesMap.get(nodeId)
                      if (!n) return { x: 0, y: 0 }
                      let x = n.position.x
                      let y = n.position.y
                      let pid = n.parentId
                      while (pid) {
                        const p = nodesMap.get(pid)
                        if (!p) break
                        x += p.position.x
                        y += p.position.y
                        pid = p.parentId
                      }
                      return { x, y }
                    }

                    let newPos: { x: number; y: number }

                    if (newParentId) {
                      // Place child at a default offset inside the parent
                      newPos = { x: 20, y: 40 }
                    } else {
                      // Un-nesting: convert relative position back to absolute
                      newPos = getAbsPos(node.id)
                    }

                    setNodes((nodes) =>
                      nodes.map((n) => {
                        if (n.id === node.id) {
                          return {
                            ...n,
                            parentId: newParentId,
                            position: newPos,
                            data: {
                              ...n.data,
                              lockAnimationKey: newParentId
                                ? Date.now() + Math.random()
                                : undefined,
                            },
                          }
                        }
                        // When becoming a parent, ensure it has container dimensions
                        if (newParentId && n.id === newParentId) {
                          const hasStyleSize = n.style?.width && n.style?.height
                          const width = hasStyleSize ? undefined : (n.measured?.width || 350)
                          const height = hasStyleSize ? undefined : (n.measured?.height || 250)
                          return {
                            ...n,
                            ...(!hasStyleSize && {
                              style: {
                                ...n.style,
                                width: Math.max(width!, 350),
                                height: Math.max(height!, 250),
                              },
                            }),
                            data: {
                              ...n.data,
                              receiveChildAnimationKey: Date.now() + Math.random(),
                            },
                          }
                        }
                        return n
                      })
                    )
                  }}
                >
                  <SelectTrigger id="node-parent-process">
                    <SelectValue placeholder={t('guestNodeEditPanel.noneTopLevel')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('guestNodeEditPanel.noneTopLevel')}</SelectItem>
                    {(() => {
                      const allNodes = getNodes() as DiagramNode[]
                      const nodesMap = new Map(allNodes.map((n) => [n.id, n]))

                      return allNodes
                        .filter((n) => {
                          if (n.id === node.id || n.type !== 'process') return false

                          // Cycle check: candidate must not be a descendant of this node
                          let checkId: string | undefined = n.parentId
                          const visited = new Set<string>()
                          while (checkId) {
                            if (visited.has(checkId)) break
                            visited.add(checkId)
                            if (checkId === node.id) return false
                            checkId = nodesMap.get(checkId)?.parentId
                          }

                          // Depth check
                          const parentProcessDepth =
                            getProcessAncestorDepth(n.id, allNodes) + 1
                          const childProcessDepth = getProcessDescendantDepth(
                            node.id,
                            allNodes
                          )
                          if (
                            parentProcessDepth + 1 + childProcessDepth >
                            MAX_PROCESS_HIERARCHY_DEPTH
                          )
                            return false

                          return true
                        })
                        .map((n) => (
                          <SelectItem key={n.id} value={n.id}>
                            {n.data.label || n.id}
                          </SelectItem>
                        ))
                    })()}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t('guestNodeEditPanel.nestThisProcessInsideAnotherProcess')}
                </p>
              </div>
            )}
          </>
        )}

        {node.type === 'humanActor' && (
          <div className="space-y-2">
            <Label>{t('guestNodeEditPanel.actorType')}</Label>
            <SuggestionCombobox
              value={(node.data as { actorType?: string }).actorType || ''}
              onChange={(value) => updateNodeData({ actorType: value })}
              suggestions={[
                { value: 'user', label: t('guestNodeEditPanel.user') },
                { value: 'power_user', label: t('guestNodeEditPanel.powerUser') },
                { value: 'administrator', label: t('guestNodeEditPanel.administrator') },
                { value: 'engineer', label: t('guestNodeEditPanel.engineer') },
                { value: 'third_party', label: t('guestNodeEditPanel.thirdParty') },
                { value: 'customer', label: t('guestNodeEditPanel.customer') },
              ]}
              placeholder={t('guestNodeEditPanel.selectOrTypeActorType')}
            />
          </div>
        )}

        {node.type === 'trustZone' && (
          <>
            <div className="space-y-2">
              <Label htmlFor="node-zone-type">{t('guestNodeEditPanel.zoneType')}</Label>
              <Select
                value={getZoneType(node.data)}
                onValueChange={(value) => updateNodeData({ zoneType: value as ZoneType })}
              >
                <SelectTrigger id="node-zone-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ZONE_TYPES.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {zoneTypeHasTrustLevel(getZoneType(node.data)) && (() => {
              const trustLevel = getTrustLevel(node.data)
              return (
                <div className="space-y-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={trustLevel !== null}
                      onCheckedChange={(checked) =>
                        updateNodeData({ trustLevel: checked === true ? NEW_ZONE_TRUST_LEVEL : undefined })
                      }
                    />
                    <span className="font-medium">{t('guestNodeEditPanel.trustLevel')}</span>
                    {trustLevel === null && <span className="text-xs text-muted-foreground">{t('guestNodeEditPanel.notSet')}</span>}
                  </label>
                  {trustLevel !== null && (
                    <>
                      <Slider
                        value={[trustLevel]}
                        onValueChange={([value]) => updateNodeData({ trustLevel: value })}
                        min={0}
                        max={100}
                        step={1}
                        className="w-full"
                      />
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{t('guestNodeEditPanel.untrustedHint')}</span>
                        <span className="font-medium text-foreground">{trustLevel}</span>
                        <span>{t('guestNodeEditPanel.restrictedHint')}</span>
                      </div>
                    </>
                  )}
                </div>
              )
            })()}

            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.zoneColor')}</Label>
              <Select
                value={(node.data as { zoneColor?: string }).zoneColor || '#22c55e'}
                onValueChange={(value) => updateNodeData({ zoneColor: value })}
              >
                <SelectTrigger className="h-9">
                  <SelectValue>
                    <div className="flex items-center gap-2">
                      <div
                        className="w-3 h-3 rounded-full border"
                        style={{ backgroundColor: getZoneColorConfig((node.data as { zoneColor?: string }).zoneColor).borderColor }}
                      />
                      {ZONE_COLOR_OPTIONS.find(o => o.borderColor === ((node.data as { zoneColor?: string }).zoneColor || '#22c55e'))?.label || t('guestNodeEditPanel.green')}
                    </div>
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ZONE_COLOR_OPTIONS.map((option) => (
                    <SelectItem key={option.borderColor} value={option.borderColor}>
                      <div className="flex items-center gap-2">
                        <div
                          className="w-3 h-3 rounded-full border"
                          style={{ backgroundColor: option.borderColor }}
                        />
                        {option.label}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.technology')}</Label>
              <Input
                value={(node.data as { technology?: string }).technology || ''}
                onChange={(e) => updateNodeData({ technology: e.target.value })}
                placeholder={t('guestNodeEditPanel.eGAwsVpcFirewall')}
              />
            </div>

            {/* Trust Boundaries (read-only) */}
            {(() => {
              const allEdges = getEdges()
              const boundaryEdges = allEdges.filter(
                (e) =>
                  e.type === 'trustBoundary' &&
                  (e.source === node.id || e.target === node.id)
              )
              if (boundaryEdges.length === 0) return null
              const allNodes = getNodes()
              return (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
                      {t('guestNodeEditPanel.trustBoundaries')}
                    </Label>
                    <div className="space-y-1">
                      {boundaryEdges.map((boundaryEdge) => {
                        const isSource = boundaryEdge.source === node.id
                        const otherNodeId = isSource ? boundaryEdge.target : boundaryEdge.source
                        const otherNode = allNodes.find((n) => n.id === otherNodeId)
                        const otherLabel = otherNode?.data?.label
                          ? String(otherNode.data.label)
                          : otherNodeId
                        return (
                          <div
                            key={boundaryEdge.id}
                            className="flex items-center gap-2 p-2 rounded-md bg-muted/50 text-sm"
                          >
                            <ArrowRight
                              className={`h-3 w-3 text-orange-600 ${isSource ? '' : 'rotate-180'} dark:text-orange-400`}
                            />
                            <span className="text-muted-foreground">
                              {isSource ? t('guestNodeEditPanel.to') : t('guestNodeEditPanel.from')}:
                            </span>
                            <span className="font-medium">{otherLabel}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </>
              )
            })()}
          </>
        )}

        {node.type === 'systemActor' && (
          <>
            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.systemType')}</Label>
              <SuggestionCombobox
                value={(node.data as { systemType?: string }).systemType || ''}
                onChange={(value) => updateNodeData({ systemType: value })}
                suggestions={[
                  { value: 'api', label: t('guestNodeEditPanel.thirdPartyApi') },
                  { value: 'legacy', label: t('guestNodeEditPanel.legacySystem') },
                  { value: 'partner', label: t('guestNodeEditPanel.partnerSystem') },
                  { value: 'third_party', label: t('guestNodeEditPanel.thirdPartyService') },
                  { value: 'saas', label: t('guestNodeEditPanel.saaS') },
                  { value: 'other', label: t('guestNodeEditPanel.other') },
                ]}
                placeholder={t('guestNodeEditPanel.selectOrTypeSystemType')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-vendor">{t('guestNodeEditPanel.vendor')}</Label>
              <Input
                id="node-vendor"
                value={(node.data as { vendor?: string }).vendor || ''}
                onChange={(e) => updateNodeData({ vendor: e.target.value })}
                placeholder={t('guestNodeEditPanel.eGStripeTwilio')}
              />
            </div>
          </>
        )}

        {node.type === 'systemScope' && (
          <>
            <div className="space-y-2">
              <Label>{t('guestNodeEditPanel.technology')}</Label>
              <Input
                value={(node.data as { technology?: string }).technology || ''}
                onChange={(e) => updateNodeData({ technology: e.target.value })}
                placeholder={t('guestNodeEditPanel.eGAwsKubernetes')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-owner">{t('common:owner')}</Label>
              <Input
                id="node-owner"
                value={(node.data as { owner?: string }).owner || ''}
                onChange={(e) => updateNodeData({ owner: e.target.value })}
                placeholder={t('guestNodeEditPanel.teamOrPersonResponsible')}
              />
            </div>
          </>
        )}

        {/* Spec asset type (kind) for the nodes that sync to a component */}
        {(node.type === 'process' || node.type === 'datastore' || node.type === 'humanActor' || node.type === 'systemActor' || node.type === 'systemScope') && (
          <div className="space-y-2">
            <Label htmlFor="node-kind">{t('guestNodeEditPanel.kind')}</Label>
            <Select
              value={getComponentKind(node.data, node.type)}
              onValueChange={(value) => updateNodeData({ kind: value as ComponentKind })}
            >
              <SelectTrigger id="node-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPONENT_KINDS.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('guestNodeEditPanel.theCycloneDxAssetTypeWrittenTo')}</p>
          </div>
        )}

        {/* Parent info */}
        {parentNode && (
          <>
            <Separator />
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('guestNodeEditPanel.containedIn')}</Label>
              <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
                {parentNode.type === 'trustZone' ? (
                  <Shield className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                ) : parentNode.type === 'process' ? (
                  <Cog className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Box className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                )}
                <span className="text-sm font-medium">{parentNode.data.label}</span>
              </div>
            </div>
          </>
        )}

        {/* Extra content (e.g. guest threat section) */}
        {renderExtra && (
          <>
            <Separator />
            {renderExtra}
          </>
        )}

        {/* Node info */}
        <Separator />

        <div className="space-y-1 text-xs text-muted-foreground">
          <div>{t('guestNodeEditPanel.id', { id: node.id })}</div>
          <div>{t('guestNodeEditPanel.type', { type: node.type })}</div>
        </div>
      </div>

      {/* Footer with delete */}
      <div className="p-4 border-t">
        <Button
          variant="destructive"
          className="w-full"
          onClick={handleDelete}
        >
          <Trash2 className="h-4 w-4 mr-2" />
          {t('guestNodeEditPanel.deleteNode')}
        </Button>
      </div>
    </div>
  )
})
