import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n'
import { useReactFlow } from '@xyflow/react'
import { X, Trash2, Cog, Database, User, Server, Shield, Box, Table, ShieldCheck, ArrowRight, Link, Lock, LockOpen, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { TechnologyCombobox } from '../technology-combobox'
import { SuggestionCombobox } from '../suggestion-combobox'
import { AdvancedSection } from './AdvancedSection'
import { useDataAssets } from '@/features/threat-models/api/data-assets'
import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import {
  COMPONENT_KINDS,
  ZONE_TYPES,
  type ComponentKind,
  type ZoneType,
} from '@/types/domain'
import { getComponentKind, getZoneType, kindForNodeType } from '../../lib/canvas-defaults'
import {
  NEW_ZONE_TRUST_LEVEL,
  getTrustLevel,
  zoneTypeHasTrustLevel,
} from '../../lib/zone-trust-level'
import {
  useComponentDataAssets,
  useCreateComponentDataAsset,
  useUpdateComponentDataAsset,
  useDeleteComponentDataAsset,
} from '@/features/threat-models/api/component-data-assets'
import type {
  DiagramNode,
  DiagramNodeType,
  DataSensitivity,
  StickyNoteTextSize,
  TableNodeData,
} from '../../types'
import { TableSizeFields } from './TableSizeFields'
import {
  DATA_SENSITIVITY_CONFIG,
  ZONE_COLOR_OPTIONS,
  getZoneColorConfig,
  MAX_PROCESS_HIERARCHY_DEPTH,
  getProcessAncestorDepth,
  getProcessDescendantDepth,
} from '../../types'

interface NodeEditPanelProps {
  node: DiagramNode
  onClose: () => void
  threatModelId?: string
  renderExtra?: React.ReactNode
}

const nodeTypeConfig: Record<
  DiagramNodeType,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  process: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.process') }, icon: Cog, color: 'text-blue-600 dark:text-blue-400' },
  datastore: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.datastore') }, icon: Database, color: 'text-purple-600 dark:text-purple-400' },
  humanActor: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.humanActor') }, icon: User, color: 'text-green-600 dark:text-green-400' },
  systemActor: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.systemActor') }, icon: Server, color: 'text-slate-600 dark:text-muted-foreground' },
  trustZone: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.trustZone') }, icon: Shield, color: 'text-orange-600 dark:text-orange-400' },
  systemScope: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.systemScope') }, icon: Box, color: 'text-gray-600 dark:text-muted-foreground' },
  stickyNote: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.stickyNote') }, icon: Box, color: 'text-amber-700 dark:text-amber-300' },
  table: { get label() { return i18n.t('dfd-editor:nodeTypeConfig.table') }, icon: Table, color: 'text-sky-700 dark:text-sky-300' },
}

/** The "use the default" item of the kind select; Radix Select refuses an empty value. */
const DEFAULT_KIND_CHOICE = '__default__'
/** The "not linked" item of the inventory system select. */
const NO_ITEM_CHOICE = 'none'

const NODE_TYPES_WITH_KIND: DiagramNodeType[] = ['process', 'datastore', 'humanActor', 'systemActor']

/**
 * Component kind under "Advanced" (plan 11.11): the spec asset type. It
 * defaults from the node type and is only written when the user picks one, so
 * a technology change still copies the library's kind (plan M16).
 */
function ComponentKindSection({
  node,
  updateNodeData,
}: {
  node: DiagramNode
  updateNodeData: (updates: Partial<DiagramNode['data']>) => void
}) {
  const { t } = useTranslation('dfd-editor')
  const chosenKind = (node.data as { kind?: ComponentKind }).kind
  const defaultKind = kindForNodeType(node.type)
  const defaultKindLabel = COMPONENT_KINDS.find((entry) => entry.value === defaultKind)?.label ?? defaultKind
  const effectiveKind = getComponentKind(node.data, node.type)

  return (
    <>
      <Separator />
      <AdvancedSection>
        <div className="space-y-1">
          <Label htmlFor="node-kind" className="text-sm font-normal">
            {t('componentKindSection.kind')}
          </Label>
          <Select
            value={chosenKind ?? DEFAULT_KIND_CHOICE}
            onValueChange={(value) =>
              updateNodeData({ kind: value === DEFAULT_KIND_CHOICE ? undefined : (value as ComponentKind) })
            }
          >
            <SelectTrigger id="node-kind" data-testid="component-kind-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT_KIND_CHOICE}>
                <span className="text-muted-foreground">{t('componentKindSection.default', { defaultKindLabel })}</span>
              </SelectItem>
              {COMPONENT_KINDS.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {chosenKind
              ? t('componentKindSection.assetTypeHelp')
              : t('componentKindSection.assetTypeHelpWithCurrent', {
                  kind:
                    COMPONENT_KINDS.find((entry) => entry.value === effectiveKind)?.label ??
                    effectiveKind,
                })}
          </p>
        </div>
      </AdvancedSection>
    </>
  )
}

/**
 * The system scope's portfolio link: an optional pick from the items the
 * person can reach. Sync links the system asset to it and never creates or
 * deletes items.
 */
function LinkedPortfolioItemField({
  node,
  updateNodeData,
}: {
  node: DiagramNode
  updateNodeData: (updates: Partial<DiagramNode['data']>) => void
}) {
  const { t } = useTranslation('dfd-editor')
  const { data: items = [], isLoading } = usePortfolioItems()
  const linkedItemId = (node.data as { portfolioItemId?: number }).portfolioItemId
  const linkedItemMissing = linkedItemId !== undefined && !items.some((item) => item.id === linkedItemId)

  return (
    <div className="space-y-2">
      <Label htmlFor="node-portfolio-item">{t('linkedPortfolioItemField.linkedPortfolioItemOptional')}</Label>
      <Select
        value={linkedItemId !== undefined ? String(linkedItemId) : NO_ITEM_CHOICE}
        onValueChange={(value) =>
          updateNodeData({ portfolioItemId: value === NO_ITEM_CHOICE ? undefined : parseInt(value, 10) })
        }
      >
        <SelectTrigger id="node-portfolio-item" data-testid="linked-item-select">
          <SelectValue placeholder={isLoading ? t('linkedPortfolioItemField.loadingItems') : t('linkedPortfolioItemField.notLinked')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_ITEM_CHOICE}>
            <span className="text-muted-foreground">{t('linkedPortfolioItemField.notLinked')}</span>
          </SelectItem>
          {linkedItemMissing && linkedItemId !== undefined && (
            <SelectItem value={String(linkedItemId)}>{t('linkedPortfolioItemField.item', { linkedItemId })}</SelectItem>
          )}
          {items.map((item) => (
            <SelectItem key={item.id} value={String(item.id)}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        {t('linkedPortfolioItemField.drawingOrDeletingThisScopeDoes')}
      </p>
    </div>
  )
}

/**
 * Data Assets section for process/datastore nodes
 */
function DataAssetsSection({
  componentId,
  threatModelId,
}: {
  componentId: number | undefined
  threatModelId: string | undefined
}) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const [linkingAsset, setLinkingAsset] = useState(false)
  const [selectedAssetId, setSelectedAssetId] = useState<string>('')

  const { data: componentDataAssets = [] } = useComponentDataAssets(componentId)
  const { data: allDataAssets = [] } = useDataAssets(threatModelId)
  const createMutation = useCreateComponentDataAsset()
  const updateMutation = useUpdateComponentDataAsset()
  const deleteMutation = useDeleteComponentDataAsset()

  if (!componentId) return null

  // Filter out already-linked data assets
  const linkedAssetIds = new Set(componentDataAssets.map((cda) => cda.dataAsset))
  const availableAssets = allDataAssets.filter((asset) => !linkedAssetIds.has(asset.id))

  const handleLinkAsset = () => {
    if (!selectedAssetId) return
    createMutation.mutate(
      {
        component: componentId,
        dataAsset: parseInt(selectedAssetId, 10),
        dataState: 'processed',
        encrypted: false,
      },
      {
        onSuccess: () => {
          setSelectedAssetId('')
          setLinkingAsset(false)
        },
      }
    )
  }

  return (
    <>
      <Separator />
      <div className="space-y-2">
        <Label className="flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
          {t('dataAssetsSection.dataAssets')}
          {componentDataAssets.length > 0 && (
            <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
              {componentDataAssets.length}
            </Badge>
          )}
        </Label>

        {/* Linked assets list */}
        {componentDataAssets.length > 0 && (
          <div className="space-y-1.5">
            {componentDataAssets.map((cda) => (
              <div
                key={cda.id}
                className="flex items-center gap-2 p-2 rounded-md bg-muted/50 text-sm"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{cda.dataAssetName}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <Badge variant="outline" className="text-[10px] h-4 px-1">
                      {cda.dataState === 'at_rest' ? t('dataAssetsSection.atRest') : t('dataAssetsSection.processed')}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Checkbox
                    checked={cda.encrypted}
                    onCheckedChange={(checked) =>
                      updateMutation.mutate({
                        id: cda.id,
                        data: { encrypted: !!checked },
                      })
                    }
                    title={t('dataAssetsSection.encrypted')}
                  />
                  {cda.encrypted ? (
                    <Lock className="h-3 w-3 text-green-600 dark:text-green-400" />
                  ) : (
                    <LockOpen className="h-3 w-3 text-muted-foreground" />
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() => deleteMutation.mutate(cda.id)}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Link Asset UI */}
        {linkingAsset ? (
          <div className="space-y-2">
            <Select value={selectedAssetId} onValueChange={setSelectedAssetId}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder={t('dataAssetsSection.selectADataAsset')} />
              </SelectTrigger>
              <SelectContent>
                {availableAssets.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">
                    {t('dataAssetsSection.noAvailableAssets')}
                  </div>
                ) : (
                  availableAssets.map((asset) => (
                    <SelectItem key={asset.id} value={String(asset.id)}>
                      {asset.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                className="h-7 text-xs flex-1"
                disabled={!selectedAssetId || createMutation.isPending}
                onClick={handleLinkAsset}
              >
                {t('dataAssetsSection.link')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setLinkingAsset(false)
                  setSelectedAssetId('')
                }}
              >
                {t('common:cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1 w-full"
            onClick={() => setLinkingAsset(true)}
          >
            <Link className="h-3 w-3" />
            {t('dataAssetsSection.linkAsset')}
          </Button>
        )}
      </div>
    </>
  )
}

export const NodeEditPanel = memo(function NodeEditPanel({
  node,
  onClose,
  threatModelId,
  renderExtra,
}: NodeEditPanelProps) {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const { setNodes, getNodes, getEdges, setEdges } = useReactFlow()

  const typeConfig = nodeTypeConfig[node.type as DiagramNodeType]
  const Icon = typeConfig?.icon || Cog

  // Find parent node if exists
  const parentNode = node.parentId
    ? (getNodes() as DiagramNode[]).find((n) => n.id === node.parentId)
    : null

  // Zone fields (plan 4.5): the type is a badge in the header; the trust
  // level is shown for trust and network zones and may be "not set".
  const zoneType = node.type === 'trustZone' ? getZoneType(node.data) : null
  const zoneTypeLabel = zoneType
    ? ZONE_TYPES.find((entry) => entry.value === zoneType)?.label ?? t('nodeEditPanel.zone')
    : null
  const trustLevel = getTrustLevel(node.data)

  // A system scope drawn inside another scope is a subsystem (plan F20).
  const scopeKindFromNesting: ComponentKind = parentNode?.type === 'systemScope' ? 'subsystem' : 'system'
  const scopeKind = (node.data as { kind?: ComponentKind }).kind ?? scopeKindFromNesting

  // Pending technology change awaiting confirmation
  const [pendingTechnology, setPendingTechnology] = useState<string | null>(null)

  const updateNodeData = (updates: Partial<DiagramNode['data']>) => {
    setNodes((nodes) =>
      nodes.map((n) =>
        n.id === node.id ? { ...n, data: { ...n.data, ...updates } } : n
      )
    )
  }

  const handleTechnologyChange = (newValue: string) => {
    const currentTechnology = (node.data as { technology?: string }).technology
    const componentId = (node.data as { componentId?: number }).componentId

    // Show confirmation only when: component is synced, has an existing technology, and it's changing
    if (componentId && currentTechnology && newValue !== currentTechnology) {
      setPendingTechnology(newValue)
    } else {
      updateNodeData({ technology: newValue })
    }
  }

  const confirmTechnologyChange = () => {
    if (pendingTechnology !== null) {
      updateNodeData({ technology: pendingTechnology })
      setPendingTechnology(null)
    }
  }

  const handleDelete = () => {
    const nodes = getNodes() as DiagramNode[]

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
    setEdges((edges) =>
      edges.filter((e) => e.source !== node.id && e.target !== node.id)
    )

    onClose()
  }

  return (
    <div className="w-80 bg-background border-l h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className={`h-5 w-5 shrink-0 ${typeConfig?.color}`} />
          <span className="font-medium">{typeConfig?.label || t('nodeEditPanel.node')}</span>
          {zoneTypeLabel && (
            <Badge variant="outline" className="text-[10px] h-5 px-1.5 truncate" title={zoneTypeLabel}>
              {zoneTypeLabel}
            </Badge>
          )}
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
            <Label htmlFor="node-label">{t('nodeEditPanel.message')}</Label>
            <Textarea
              id="node-label"
              value={node.data.label || ''}
              onChange={(e) => updateNodeData({ label: e.target.value })}
              placeholder={t('nodeEditPanel.enterNoteText')}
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
                placeholder={node.type === 'trustZone' ? t('nodeEditPanel.eGProductionVpcDmz') : t('nodeEditPanel.enterName')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-description">{t('common:description')}</Label>
              <Textarea
                id="node-description"
                value={node.data.description || ''}
                onChange={(e) => updateNodeData({ description: e.target.value })}
                placeholder={t('nodeEditPanel.enterDescription')}
                rows={3}
              />
            </div>
          </>
        )}

        <Separator />

        {node.type === 'stickyNote' && (
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>{t('nodeEditPanel.noteColor')}</Label>
              <Select value={(node.data as { noteColor?: string }).noteColor || 'yellow'} onValueChange={(value) => updateNodeData({ noteColor: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="yellow">{t('nodeEditPanel.yellow')}</SelectItem>
                  <SelectItem value="blue">{t('nodeEditPanel.blue')}</SelectItem>
                  <SelectItem value="green">{t('nodeEditPanel.green')}</SelectItem>
                  <SelectItem value="pink">{t('nodeEditPanel.pink')}</SelectItem>
                  <SelectItem value="orange">{t('nodeEditPanel.orange')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t('nodeEditPanel.textSize')}</Label>
              <Select
                value={(node.data as { textSize?: StickyNoteTextSize }).textSize || 'medium'}
                onValueChange={(value) => updateNodeData({ textSize: value as StickyNoteTextSize })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="small">{t('nodeEditPanel.small')}</SelectItem>
                  <SelectItem value="medium">{t('nodeEditPanel.medium')}</SelectItem>
                  <SelectItem value="large">{t('nodeEditPanel.large')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!(node.data as { bold?: boolean }).bold} onCheckedChange={(checked) => updateNodeData({ bold: checked === true })} />{t('nodeEditPanel.boldText')}</label>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!(node.data as { italic?: boolean }).italic} onCheckedChange={(checked) => updateNodeData({ italic: checked === true })} />{t('nodeEditPanel.italicText')}</label>
          </div>
        )}

        {node.type === 'table' && (
          <TableSizeFields
            data={node.data as unknown as TableNodeData}
            updateNodeData={updateNodeData}
          />
        )}

        {/* Type-specific fields */}
        {(node.type === 'process' || node.type === 'datastore') && (
          <>
            <div className="space-y-2">
              <Label>{t('nodeEditPanel.technology')}</Label>
              {threatModelId ? (
                <TechnologyCombobox
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={handleTechnologyChange}
                  filterNodeType={node.type as 'process' | 'datastore'}
                  placeholder={
                    node.type === 'datastore'
                      ? t('nodeEditPanel.selectStorageDatabase')
                      : t('nodeEditPanel.selectComputeBackend')
                  }
                  threatModelId={threatModelId}
                />
              ) : (
                <Input
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={(e) => updateNodeData({ technology: e.target.value })}
                  placeholder={
                    node.type === 'datastore'
                      ? t('nodeEditPanel.eGPostgreSqlRedis')
                      : t('nodeEditPanel.eGNodeJsPython')
                  }
                />
              )}
            </div>

            {node.type === 'datastore' && (
              <div className="space-y-2">
                <Label htmlFor="node-storeType">{t('nodeEditPanel.storeType')}</Label>
                <Select
                  value={(node.data as { dataStoreType?: string }).dataStoreType || ''}
                  onValueChange={(value) => updateNodeData({ dataStoreType: value })}
                >
                  <SelectTrigger id="node-storeType">
                    <SelectValue placeholder={t('nodeEditPanel.selectStoreType')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sql">{t('nodeEditPanel.sql')}</SelectItem>
                    <SelectItem value="key_value">{t('nodeEditPanel.keyValue')}</SelectItem>
                    <SelectItem value="document">{t('nodeEditPanel.document')}</SelectItem>
                    <SelectItem value="object">{t('nodeEditPanel.object')}</SelectItem>
                    <SelectItem value="graph">{t('nodeEditPanel.graph')}</SelectItem>
                    <SelectItem value="time_series">{t('nodeEditPanel.timeSeries')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="node-sensitivity">{t('nodeEditPanel.dataSensitivity')}</Label>
              <Select
                value={(node.data as { dataSensitivity?: DataSensitivity }).dataSensitivity || ''}
                onValueChange={(value) =>
                  updateNodeData({ dataSensitivity: value as DataSensitivity })
                }
              >
                <SelectTrigger id="node-sensitivity">
                  <SelectValue placeholder={t('nodeEditPanel.selectSensitivity')} />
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
                <Label htmlFor="node-parent-process">{t('nodeEditPanel.parentProcess')}</Label>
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
                    <SelectValue placeholder={t('nodeEditPanel.noneTopLevel')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('nodeEditPanel.noneTopLevel')}</SelectItem>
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
                  {t('nodeEditPanel.nestThisProcessInsideAnotherProcess')}
                </p>
              </div>
            )}


            {/* Data Assets - only shown when component has been synced */}
            <DataAssetsSection
              componentId={(node.data as { componentId?: number }).componentId}
              threatModelId={threatModelId}
            />
          </>
        )}

        {/* Kind, under Advanced, for every node that syncs to a component row */}
        {NODE_TYPES_WITH_KIND.includes(node.type as DiagramNodeType) && (
          <ComponentKindSection node={node} updateNodeData={updateNodeData} />
        )}

        {node.type === 'humanActor' && (
          <div className="space-y-2">
            <Label>{t('nodeEditPanel.actorType')}</Label>
            <SuggestionCombobox
              value={(node.data as { actorType?: string }).actorType || ''}
              onChange={(value) => updateNodeData({ actorType: value })}
              suggestions={[
                { value: 'user', label: t('nodeEditPanel.user') },
                { value: 'power_user', label: t('nodeEditPanel.powerUser') },
                { value: 'administrator', label: t('nodeEditPanel.administrator') },
                { value: 'engineer', label: t('nodeEditPanel.engineer') },
                { value: 'third_party', label: t('nodeEditPanel.thirdParty') },
                { value: 'customer', label: t('nodeEditPanel.customer') },
              ]}
              placeholder={t('nodeEditPanel.selectOrTypeActorType')}
            />
          </div>
        )}

        {node.type === 'trustZone' && zoneType && (
          <>
            <div className="space-y-2">
              <Label htmlFor="node-zone-type">{t('common:type')}</Label>
              <Select
                value={zoneType}
                onValueChange={(value) => updateNodeData({ zoneType: value as ZoneType })}
              >
                <SelectTrigger id="node-zone-type" data-testid="zone-type-select">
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

            {/* Trust level: trust and network zones only, with a "not set" state */}
            {zoneTypeHasTrustLevel(zoneType) && (
              <div className="space-y-3" data-testid="zone-trust-level-field">
                <div className="flex items-center justify-between">
                  <Label>{t('nodeEditPanel.trustLevel')}</Label>
                  {trustLevel === null ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-xs"
                      onClick={() => updateNodeData({ trustLevel: NEW_ZONE_TRUST_LEVEL })}
                    >
                      {t('nodeEditPanel.setLevel')}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 text-xs text-muted-foreground"
                      onClick={() => updateNodeData({ trustLevel: undefined })}
                    >
                      {t('common:clear')}
                    </Button>
                  )}
                </div>
                {trustLevel === null ? (
                  <p className="text-xs text-muted-foreground">{t('nodeEditPanel.notSet')}</p>
                ) : (
                  <>
                    <Slider
                      value={[trustLevel]}
                      onValueChange={([value]) => updateNodeData({ trustLevel: value })}
                      min={0}
                      max={100}
                      step={1}
                      className="w-full"
                      aria-label={t('nodeEditPanel.trustLevelLabel')}
                    />
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{t('nodeEditPanel.untrustedHint')}</span>
                      <span className="font-medium text-foreground" data-testid="zone-trust-level-value">
                        {trustLevel}
                      </span>
                      <span>{t('nodeEditPanel.restrictedHint')}</span>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label>{t('nodeEditPanel.zoneColor')}</Label>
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
                      {ZONE_COLOR_OPTIONS.find(o => o.borderColor === ((node.data as { zoneColor?: string }).zoneColor || '#22c55e'))?.label || t('nodeEditPanel.green')}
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
              <Label>{t('nodeEditPanel.technology')}</Label>
              {threatModelId ? (
                <TechnologyCombobox
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={(value) => updateNodeData({ technology: value })}
                  filterNodeType="trustZone"
                  placeholder={t('nodeEditPanel.selectNetworkingSecurity')}
                  threatModelId={threatModelId}
                />
              ) : (
                <Input
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={(e) => updateNodeData({ technology: e.target.value })}
                  placeholder={t('nodeEditPanel.eGAwsVpcFirewall')}
                />
              )}
            </div>

            {/* Boundaries (read-only) */}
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
                      {t('nodeEditPanel.boundaries')}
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
                              {isSource ? t('nodeEditPanel.to') : t('nodeEditPanel.from')}:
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
              <Label>{t('nodeEditPanel.systemType')}</Label>
              <SuggestionCombobox
                value={(node.data as { systemType?: string }).systemType || ''}
                onChange={(value) => updateNodeData({ systemType: value })}
                suggestions={[
                  { value: 'api', label: t('nodeEditPanel.thirdPartyApi') },
                  { value: 'legacy', label: t('nodeEditPanel.legacySystem') },
                  { value: 'partner', label: t('nodeEditPanel.partnerSystem') },
                  { value: 'third_party', label: t('nodeEditPanel.thirdPartyService') },
                  { value: 'saas', label: t('nodeEditPanel.saaS') },
                  { value: 'other', label: t('nodeEditPanel.other') },
                ]}
                placeholder={t('nodeEditPanel.selectOrTypeSystemType')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-vendor">{t('nodeEditPanel.vendor')}</Label>
              <Input
                id="node-vendor"
                value={(node.data as { vendor?: string }).vendor || ''}
                onChange={(e) => updateNodeData({ vendor: e.target.value })}
                placeholder={t('nodeEditPanel.eGStripeTwilio')}
              />
            </div>
          </>
        )}

        {node.type === 'systemScope' && (
          <>
            {/* System or subsystem (the component's kind). A scope drawn inside
                another scope is a subsystem; the choice follows the nesting
                unless the user picks otherwise. */}
            <div className="space-y-2">
              <Label htmlFor="node-scope-kind">{t('nodeEditPanel.thisIsA')}</Label>
              <Select
                value={scopeKind}
                onValueChange={(value) => updateNodeData({ kind: value as ComponentKind })}
              >
                <SelectTrigger id="node-scope-kind" data-testid="scope-kind-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="system">{t('nodeEditPanel.system')}</SelectItem>
                  <SelectItem value="subsystem">{t('nodeEditPanel.subsystem')}</SelectItem>
                </SelectContent>
              </Select>
              {scopeKindFromNesting === 'subsystem' && (
                <p className="text-xs text-muted-foreground">
                  {parentNode?.data.label
                    ? t('nodeEditPanel.drawnInside', { name: String(parentNode.data.label) })
                    : t('nodeEditPanel.drawnInsideAnotherScope')}
                </p>
              )}
            </div>

            {threatModelId && (
              <LinkedPortfolioItemField node={node} updateNodeData={updateNodeData} />
            )}

            <div className="space-y-2">
              <Label>{t('nodeEditPanel.technology')}</Label>
              {threatModelId ? (
                <TechnologyCombobox
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={(value) => updateNodeData({ technology: value })}
                  filterNodeType="systemScope"
                  placeholder={t('nodeEditPanel.selectInfrastructure')}
                  threatModelId={threatModelId}
                />
              ) : (
                <Input
                  value={(node.data as { technology?: string }).technology || ''}
                  onChange={(e) => updateNodeData({ technology: e.target.value })}
                  placeholder={t('nodeEditPanel.eGAwsKubernetes')}
                />
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="node-owner">{t('common:owner')}</Label>
              <Input
                id="node-owner"
                value={(node.data as { owner?: string }).owner || ''}
                onChange={(e) => updateNodeData({ owner: e.target.value })}
                placeholder={t('nodeEditPanel.whoIsResponsible')}
              />
            </div>
          </>
        )}

        {/* Parent info */}
        {parentNode && (
          <>
            <Separator />
            <div className="space-y-2">
              <Label className="text-muted-foreground">{t('nodeEditPanel.containedIn')}</Label>
              <div className="flex items-center gap-2 p-2 rounded-md bg-muted/50">
                {parentNode.type === 'trustZone' ? (
                  <Shield className="h-4 w-4 text-orange-600 dark:text-orange-400" />
                ) : parentNode.type === 'process' ? (
                  <Cog className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Box className="h-4 w-4 text-gray-600 dark:text-muted-foreground" />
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
          <div>{t('nodeEditPanel.id', { id: node.id })}</div>
          <div>{t('nodeEditPanel.type', { type: node.type })}</div>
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
          {t('nodeEditPanel.deleteNode')}
        </Button>
      </div>

      {/* Technology change confirmation dialog */}
      <AlertDialog open={pendingTechnology !== null} onOpenChange={(open) => { if (!open) setPendingTechnology(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500 dark:text-amber-400" />
              {t('nodeEditPanel.changeTechnology')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('nodeEditPanel.thisComponentHasAlreadyBeenSynced')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common:cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmTechnologyChange}>
              {t('nodeEditPanel.changeTechnologyTitle')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
})
