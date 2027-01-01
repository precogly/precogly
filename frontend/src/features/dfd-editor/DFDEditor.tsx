import { canvasLabels } from '@/lib/canvas-labels'
import { useCallback, useMemo, useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ReactFlow,
  Background,
  Controls,
  ReactFlowProvider,
  ConnectionMode,
  useReactFlow,
  useViewport,
  type Connection,
  type XYPosition,
  addEdge,
  reconnectEdge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Save, Clock, Loader2, Pencil, Trash2, ShieldAlert, Info, Undo2, Redo2, HelpCircle, LayoutTemplate, ImageDown, PanelLeft, MoreHorizontal, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DeleteDFDDialog } from '@/features/threat-models/components'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/format'
import { useThreatModel, useDeleteDFD, useBlueprints } from '@/features/threat-models/api/threat-models'
import { OwlMark } from '@/features/ai/components/OwlMark'
import { AI_PROVIDER_SETTINGS_PATH } from '@/features/ai/constants'
// DFD Editor internal imports
import { canvasNodeTypes, canvasEdgeTypes } from './components/nodes/CanvasNodeWrapper'
import { NodeEditPanel } from './components/panels/NodeEditPanel'
import { EdgeEditPanel } from './components/panels/EdgeEditPanel'
import { CanvasThreatSection } from './components/panels/CanvasThreatSection'
import { useThreatAnalysis } from '@/features/threat-models/api/threats'
import { DEFAULT_FLOW_TYPE, FLOW_TYPES, type FlowType } from '@/types/domain'
import { getFlowType } from './lib/canvas-defaults'
import {
  describeVisibleFlowTypes,
  isFlowFilterActive,
  isFlowTypeVisible,
  toggleFlowTypeVisibility,
} from './lib/flow-visibility'
import { TrustBoundaryEdgeEditPanel } from './components/panels/TrustBoundaryEdgeEditPanel'
import { ComponentPanel } from './components/panels/ComponentPanel'
import { TemplateBrowser } from './components/TemplateBrowser'
import { ExternalReferences } from '@/features/references/components/ExternalReferences'
import { GenerateDFDDialog } from '@/features/ai/components/GenerateDFDDialog'
import { useDfdAiAvailability } from '@/features/ai/api/generate-dfd'
import { ExportImageDialog } from './components/ExportImageDialog'
import { CanvasOverlays } from './components/CanvasOverlays'
import { DFDNotationProvider } from './context/DFDNotationContext'
import { useDiagramState } from './hooks/useDiagramState'
import { useParentRelationships } from './hooks/useParentRelationships'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useConnectionMode } from './hooks/useConnectionMode'
import { useBoundaryMode } from './hooks/useBoundaryMode'
import type { DiagramNode, DiagramEdge, DataFlowEdge, TrustBoundaryEdge } from './types'
import { canHaveThreats, nameOfShape, targetOfShape } from './lib/canvas-threats'
import { ShapePanel } from './components/panels/ShapePanel'
import { useCreateNode, useHandleDrop } from './hooks/useCreateNode'
import { type DFDNotationStyle, NOTATION_NODE_SIZES } from './types/notation'
import { exportDiagramImage, type ExportImageOptions } from './lib/export-diagram-image'
import { isActiveThreat } from '@/types/triage'
import {
  EditPanelSlot,
  TerrainExplorer,
  ViewModeToggle,
  useTerrainSelection,
  useViewMode,
  type TerrainSelection,
  type TerrainThreat,
} from './components/terrain-view'

function DFDEditorContent() {
  const { t } = useTranslation(['dfd-editor', 'common'])
  const { diagramId, id: threatModelId } = useParams<{ id: string; diagramId: string }>()
  const navigate = useNavigate()
  const reactFlowWrapper = useRef<HTMLDivElement>(null)

  // State for UI
  const [selectedNode, setSelectedNode] = useState<DiagramNode | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<DiagramEdge | null>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showGenerateDFD, setShowGenerateDFD] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [showComponentPanel, setShowComponentPanel] = useState(true)
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const { viewMode, setViewMode, castleShown } = useViewMode()

  // ReactFlow instance for coordinate conversion and edge queries
  const { screenToFlowPosition, getEdges, getViewport, setViewport, getNodesBounds } = useReactFlow()
  const { x: viewportX, y: viewportY, zoom } = useViewport()

  // Delete DFD mutation
  const deleteDFDMutation = useDeleteDFD()

  // Readers, and everyone on a retired threat model, look but don't change.
  const { data: threatModel } = useThreatModel(threatModelId || '')
  const canEdit = ['write', 'approve'].includes(threatModel?.myLevel ?? '') && !threatModel?.retiredAt

  // Diagram state management
  const {
    diagram,
    nodes,
    edges,
    initialNotationStyle,
    initialVisibleFlowTypes,
    isLoading,
    isSaving,
    isError,
    setNodes,
    setEdges,
    onNodesChange,
    onEdgesChange,
    saveNow,
    setVisibleFlowTypes: storeVisibleFlowTypes,
    updateTitle,
    undo,
    redo,
    canUndo,
    canRedo,
    hasUnsavedChanges,
    lastSaved,
  } = useDiagramState({
    diagramId: diagramId || '',
    autoSaveInterval: 30000,
    readOnly: !canEdit,
  })

  // Notation style state
  const [notationStyle, setNotationStyle] = useState<DFDNotationStyle>(initialNotationStyle)

  // Take over the notation of the diagram once it has loaded
  const [loadedNotationStyle, setLoadedNotationStyle] = useState(initialNotationStyle)
  if (loadedNotationStyle !== initialNotationStyle) {
    setLoadedNotationStyle(initialNotationStyle)
    setNotationStyle(initialNotationStyle)
  }

  // The flow type filter (the "physical view", plan F22): canvas state like
  // the notation, stored on the canvas root as `visibleFlowTypes`. The loaded
  // value applies until the user changes it here; no effect needed to sync.
  const [visibleFlowTypesChoice, setVisibleFlowTypesChoice] = useState<{
    diagramId: string | undefined
    value: FlowType[] | undefined
  } | null>(null)
  const visibleFlowTypes =
    visibleFlowTypesChoice && visibleFlowTypesChoice.diagramId === diagramId
      ? visibleFlowTypesChoice.value
      : initialVisibleFlowTypes

  const handleToggleFlowType = useCallback(
    (flowType: FlowType) => {
      const next = toggleFlowTypeVisibility(visibleFlowTypes, flowType)
      setVisibleFlowTypesChoice({ diagramId, value: next })
      storeVisibleFlowTypes(next)
      // A flow that just went out of view should not keep its panel open.
      setSelectedEdge((current) =>
        current?.type === 'dataFlow' && !isFlowTypeVisible(getFlowType(current.data), next) ? null : current
      )
    },
    [visibleFlowTypes, storeVisibleFlowTypes, diagramId]
  )

  const handleShowAllFlowTypes = useCallback(() => {
    setVisibleFlowTypesChoice({ diagramId, value: undefined })
    storeVisibleFlowTypes(undefined)
  }, [storeVisibleFlowTypes, diagramId])

  // Handle notation change — resize affected nodes to new notation defaults
  const handleNotationChange = useCallback(
    (newNotation: DFDNotationStyle) => {
      setNotationStyle(newNotation)
      const newSizes = NOTATION_NODE_SIZES[newNotation]

      setNodes((currentNodes) => {
        // Determine which process nodes are containers (have children)
        const containerProcessIds = new Set(
          currentNodes
            .filter((n) => n.parentId)
            .map((n) => n.parentId!)
            .filter((parentId) => currentNodes.find((n) => n.id === parentId)?.type === 'process')
        )

        return currentNodes.map((node) => {
          if (
            (node.type === 'process' && !containerProcessIds.has(node.id)) ||
            node.type === 'datastore'
          ) {
            const defaultSize = newSizes[node.type]
            if (defaultSize) {
              return {
                ...node,
                style: { ...node.style, width: defaultSize.width, height: defaultSize.height },
              }
            }
          }
          return node
        })
      })
    },
    [setNodes]
  )

  // State for editable title
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  // Blueprint context: the diagram belongs to one blueprint; name it in the
  // header when the model has more than one (plan 11.2, 11.11 "Switcher").
  const { data: blueprints } = useBlueprints(threatModelId)
  const diagramBlueprint = blueprints?.find((blueprint) => blueprint.id === diagram?.blueprint)
  const blueprintContextLabel =
    blueprints && blueprints.length > 1 && diagramBlueprint ? t('dfdEditorContent.blueprint', { name: diagramBlueprint.name }) : null

  // Fetch threat data for canvas badges and threat sections
  const { data: threatData } = useThreatAnalysis(threatModelId)

  // AI availability for Generate DFD button
  const { data: aiAvailability } = useDfdAiAvailability(threatModelId)
  const aiAvailable = aiAvailability?.available ?? false

  // Parent relationship detection
  const { updateParentRelationships } = useParentRelationships()

  // Connection mode hook
  const {
    connectionMode,
    setConnectionMode,
    connectionSourceId,
    connectionSourcePosition,
    mousePosition,
    getAbsolutePosition,
    handleNodeClickForConnection,
    handleMouseMove,
    handlePaneClickForConnection,
  } = useConnectionMode({ nodes, edges, setEdges, screenToFlowPosition })

  // Boundary mode hook
  const {
    boundaryMode,
    setBoundaryMode,
    boundarySourceId,
    boundarySourceZoneInfo,
    handleNodeClickForBoundary,
    cancelBoundaryMode,
  } = useBoundaryMode({ nodes, setEdges, getEdges: getEdges as () => DiagramEdge[], getAbsolutePosition })

  // Mutual exclusion handlers for connection and boundary modes
  const handleConnectionModeChange = useCallback(
    (enabled: boolean) => {
      if (enabled) setBoundaryMode(false)
      setConnectionMode(enabled)
    },
    [setBoundaryMode, setConnectionMode]
  )

  const handleBoundaryModeChange = useCallback(
    (enabled: boolean) => {
      if (enabled) setConnectionMode(false)
      setBoundaryMode(enabled)
    },
    [setConnectionMode, setBoundaryMode]
  )

  const getCanvasCenterPosition = useCallback((): XYPosition => {
    const bounds = reactFlowWrapper.current?.getBoundingClientRect()

    return screenToFlowPosition({
      x: bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2,
      y: bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2,
    })
  }, [screenToFlowPosition])

  // Drag-and-drop from toolbar
  const { createNode } = useCreateNode(notationStyle)

  const { handleDragOver, handleDrop } = useHandleDrop({
    screenToFlowPosition,
    createNode,
    nodes,
    setNodes,
    updateParentRelationships,
    setSelectedNode,
  })

  // Handle node click - delegates to mode hooks then falls through to selection
  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: DiagramNode) => {
      // Try boundary mode first
      const boundaryResult = handleNodeClickForBoundary(node)
      if (boundaryResult.consumed) {
        if (boundaryResult.selectedEdge) {
          setSelectedEdge(boundaryResult.selectedEdge)
          setSelectedNode(null)
        }
        return
      }

      // Try connection mode
      if (handleNodeClickForConnection(node)) return

      // Normal mode: select node for editing
      setSelectedNode(node)
      setSelectedEdge(null)
    },
    [handleNodeClickForBoundary, handleNodeClickForConnection]
  )

  // Handle edge selection
  const handleEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: DiagramEdge) => {
      setSelectedEdge(edge)
      setSelectedNode(null)
    },
    []
  )

  const startEdgeEditing = useCallback((initialText: string) => {
    setEdges((currentEdges) => currentEdges.map((edge) =>
      edge.selected
        ? { ...edge, data: { ...edge.data, label: initialText, isInlineEditing: true } }
        : edge
    ))
  }, [setEdges])

  const handleEdgeDoubleClick = useCallback(
    (_event: React.MouseEvent, edge: DiagramEdge) => {
      if (!canEdit || edge.type !== 'dataFlow') return
      setEdges((currentEdges) => currentEdges.map((currentEdge) => {
        if (currentEdge.type !== 'dataFlow') return currentEdge
        return {
          ...currentEdge,
          data: { ...currentEdge.data, isInlineEditing: currentEdge.id === edge.id },
        }
      }))
    },
    [canEdit, setEdges]
  )

  // Handle double-click on node to enable inline label editing
  const handleNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: DiagramNode) => {
      if (!canEdit) return
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: { ...n.data, isInlineEditing: n.id === node.id },
        }))
      )
    },
    [canEdit, setNodes]
  )

  // Handle pane click (deselect)
  const handlePaneClick = useCallback(() => {
    setSelectedNode(null)
    setSelectedEdge(null)
    handlePaneClickForConnection()
    // Clear any inline editing state
    setNodes((nds) =>
      nds.some((n) => n.data.isInlineEditing)
        ? nds.map((n) =>
            n.data.isInlineEditing ? { ...n, data: { ...n.data, isInlineEditing: false } } : n
          )
        : nds
    )
    setEdges((eds) =>
      eds.some((edge) => edge.data?.isInlineEditing)
        ? eds.map((edge) =>
            edge.data?.isInlineEditing ? { ...edge, data: { ...edge.data, isInlineEditing: false } } : edge
          )
        : eds
    )
    // Boundary source is NOT cleared here — React Flow fires onPaneClick
    // alongside onNodeClick for container nodes (trust zones)
  }, [handlePaneClickForConnection, setEdges, setNodes])

  // Handle node drag end - update parent relationships
  const handleNodeDragStop = useCallback(
    () => {
      requestAnimationFrame(() => {
        updateParentRelationships(nodes, setNodes)
      })
    },
    [nodes, setNodes, updateParentRelationships]
  )

  // Handle new connections
  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return

      // Block data flow connections between trust zones
      const sourceNode = nodes.find((n) => n.id === connection.source)
      const targetNode = nodes.find((n) => n.id === connection.target)
      if (sourceNode?.type === 'trustZone' && targetNode?.type === 'trustZone') return

      const newEdge: DataFlowEdge = {
        id: `edge-${Date.now()}`,
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle,
        targetHandle: connection.targetHandle,
        type: 'dataFlow',
        animated: true,
        data: {
          label: '',
          flowType: DEFAULT_FLOW_TYPE,
          encrypted: false,
          authentication: [],
        },
      }

      setEdges((eds) => addEdge(newEdge, eds) as DiagramEdge[])
    },
    [nodes, setEdges]
  )

  const handleReconnect = useCallback(
    (oldEdge: DiagramEdge, connection: Connection) => {
      setEdges((currentEdges) => reconnectEdge(oldEdge, connection, currentEdges) as DiagramEdge[])
    },
    [setEdges]
  )

  // Handle template insertion
  const handleInsertTemplate = useCallback(
    (templateNodes: DiagramNode[], templateEdges: DiagramEdge[]) => {
      const timestamp = Date.now()

      // Create ID mapping
      const idMap = new Map<string, string>()
      templateNodes.forEach((node, index) => {
        idMap.set(node.id, `${node.type}-${timestamp}-${index}`)
      })

      // Offset only root nodes to avoid overlap
      const offset = { x: 100, y: 100 }

      const newNodes: DiagramNode[] = templateNodes.map((node) => {
        const hasParent = node.parentId && idMap.has(node.parentId)
        return {
          ...node,
          id: idMap.get(node.id)!,
          position: hasParent
            ? node.position
            : {
                x: node.position.x + offset.x,
                y: node.position.y + offset.y,
              },
          parentId: hasParent ? idMap.get(node.parentId!) : undefined,
        }
      })

      const newEdges: DiagramEdge[] = templateEdges.map((edge, index) => ({
        ...edge,
        id: `edge-${timestamp}-${index}`,
        source: idMap.get(edge.source) || edge.source,
        target: idMap.get(edge.target) || edge.target,
      }))

      setNodes((nds) => [...nds, ...newNodes])
      setEdges((eds) => [...eds, ...newEdges])
      setShowTemplates(false)
    },
    [setNodes, setEdges]
  )

  // Keep selectedNode/selectedEdge in sync with actual node/edge data
  const currentSelectedNode = selectedNode
    ? (nodes.find((n) => n.id === selectedNode.id) as DiagramNode | undefined)
    : null

  const currentSelectedEdge = selectedEdge
    ? (edges.find((e) => e.id === selectedEdge.id) as DiagramEdge | undefined)
    : null

  // Handle deselect (also cancels boundary mode)
  const handleDeselect = useCallback(() => {
    setSelectedNode(null)
    setSelectedEdge(null)
    if (boundaryMode) {
      cancelBoundaryMode()
    }
  }, [boundaryMode, cancelBoundaryMode])

  const startNodeEditing = useCallback((initialText: string) => {
    setNodes((currentNodes) => currentNodes.map((node) =>
      node.selected
        ? { ...node, data: { ...node.data, label: initialText, isInlineEditing: true } }
        : node
    ))
  }, [setNodes])

  const pasteNodeLabel = useCallback((text: string) => {
    setNodes((currentNodes) => currentNodes.map((node) =>
      node.selected
        ? { ...node, data: { ...node.data, label: text, isInlineEditing: true } }
        : node
    ))
  }, [setNodes])

  // Wrap saveNow for keyboard shortcut to pass notation style
  const handleKeyboardSave = useCallback(async () => {
    await saveNow(notationStyle)
  }, [saveNow, notationStyle])

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onSave: handleKeyboardSave,
    onUndo: undo,
    onRedo: redo,
    onDeselect: handleDeselect,
    onStartEdgeEditing: startEdgeEditing,
    onStartNodeEditing: startNodeEditing,
    onPasteText: pasteNodeLabel,
    canvasVisible: viewMode === '2d',
    enabled: canEdit,
  })

  const fitViewOptions = useMemo(() => ({ maxZoom: 0.75 }), [])

  // The 3D view shows the active threats, the same ones the canvas badges count.
  const terrainThreats = useMemo<TerrainThreat[]>(
    () =>
      (threatData?.threats ?? [])
        .filter((threat) => isActiveThreat(threat.triageStatus))
        .map((threat) => ({
          level: threat.shownSeverity || 'negligible',
          status: threat.triageStatus,
          targetIds: threat.targets
            .map(({ nodeId, edgeId }) => nodeId ?? edgeId)
            .filter((id): id is string => Boolean(id)),
        })),
    [threatData?.threats]
  )

  // The 3D view shares the selection, so the same edit panels open beside it.
  const {
    selection: terrainSelection,
    select: selectInTerrain,
    focusInCanvas,
  } = useTerrainSelection({ nodes, edges, selectedNode, selectedEdge, setSelectedNode, setSelectedEdge })

  const handleEditIn2D = useCallback(
    (selection: TerrainSelection) => {
      setViewMode('2d')
      focusInCanvas(selection)
    },
    [focusInCanvas, setViewMode]
  )

  // Format last saved time
  const formatLastSaved = (date: Date | null) => {
    if (!date) return t('dfdEditorContent.neverSaved')
    const now = new Date()
    const diff = Math.floor((now.getTime() - date.getTime()) / 1000)
    if (diff < 60) return t('dfdEditorContent.savedJustNow')
    if (diff < 3600) return t('dfdEditorContent.savedMAgo', { floor: Math.floor(diff / 60) })
    return t('dfdEditorContent.savedHAgo', { floor: Math.floor(diff / 3600) })
  }

  // Handle title editing
  const diagramTitle = diagram?.name || ''

  const handleTitleClick = useCallback(() => {
    if (diagram && canEdit) {
      setTitleValue(diagramTitle)
      setIsEditingTitle(true)
      setTimeout(() => titleInputRef.current?.select(), 0)
    }
  }, [canEdit, diagram, diagramTitle])

  const handleTitleSave = useCallback(async () => {
    const trimmedTitle = titleValue.trim()
    if (trimmedTitle && trimmedTitle !== diagramTitle) {
      await updateTitle(trimmedTitle)
    }
    setIsEditingTitle(false)
  }, [titleValue, diagramTitle, updateTitle])

  const handleTitleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleTitleSave()
      } else if (e.key === 'Escape') {
        setIsEditingTitle(false)
      }
    },
    [handleTitleSave]
  )

  // Export diagram as image
  const handleExportImage = useCallback(
    (format: 'png' | 'svg', options?: ExportImageOptions) => {
      if (!reactFlowWrapper.current) return
      const filename = (diagramTitle || 'diagram')
        .replace(/[^a-zA-Z0-9-_ ]/g, '')
        .replace(/\s+/g, '-')
        .toLowerCase()
      return exportDiagramImage(format, filename, reactFlowWrapper.current, nodes, getViewport, setViewport, getNodesBounds, options)
    },
    [diagramTitle, getNodesBounds, getViewport, nodes, setViewport]
  )

  // Keyboard shortcut help (? key)
  useEffect(() => {
    const handleShortcutHelp = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return
      if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', handleShortcutHelp)
    return () => window.removeEventListener('keydown', handleShortcutHelp)
  }, [])

  // Handle DFD deletion
  const handleConfirmDelete = useCallback(
    (deleteOrphanedComponents: boolean) => {
      if (diagramId) {
        deleteDFDMutation.mutate(
          { dfdId: diagramId, deleteOrphanedComponents },
          {
            onSuccess: () => {
              setShowDeleteDialog(false)
              navigate(`/threat-models/${threatModelId}`)
            },
          }
        )
      }
    },
    [diagramId, deleteDFDMutation, navigate, threatModelId]
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-44px)]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (isError || !diagram) {
    return (
      <div className="flex flex-col items-center justify-center h-[calc(100vh-44px)] gap-4">
        <p className="text-muted-foreground">{t('dfdEditorContent.failedToLoadDiagram')}</p>
        <Button onClick={() => navigate(-1)}>{t('dfdEditorContent.goBack')}</Button>
      </div>
    )
  }

  const selectedShape = currentSelectedNode ?? currentSelectedEdge
  const selectedTarget = selectedShape ? targetOfShape(selectedShape, threatData) : null
  const threatSection =
    threatModelId && selectedShape && canHaveThreats(selectedShape) ? (
      <>
        <CanvasThreatSection
          key={selectedShape.id}
          threatModelId={threatModelId}
          target={selectedTarget}
          targetName={nameOfShape(selectedShape)}
          canEdit={canEdit}
        />
        {selectedTarget?.type === 'component' && (
          <ExternalReferences
            key={selectedTarget.id}
            subject={{ component: selectedTarget.id }}
            canEdit={canEdit}
          />
        )}
      </>
    ) : undefined

  return (
    <div className="flex flex-col h-[calc(100vh-44px)]">
      {/* Merged header (diagram header + toolbar items) */}
      <TooltipProvider delayDuration={300}>
        <div className="flex items-center gap-2 px-4 py-2 border-b bg-background min-h-[48px]">
          {canEdit && (
            <>
          {/* Sidebar toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className={cn('gap-1', showComponentPanel && 'bg-muted')}
                onClick={() => setShowComponentPanel((prev) => !prev)}
              >
                <PanelLeft className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {showComponentPanel
                ? t('dfdEditorContent.hideComponentPanel')
                : t('dfdEditorContent.showComponentPanel')}
            </TooltipContent>
          </Tooltip>
            </>
          )}

          <div className="mr-2 min-w-0 max-w-[240px] shrink">
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                value={titleValue}
                onChange={(e) => setTitleValue(e.target.value)}
                onBlur={handleTitleSave}
                onKeyDown={handleTitleKeyDown}
                className="font-semibold bg-transparent border-b-2 border-primary outline-none px-0 py-0 min-w-[200px]"
                autoFocus
              />
            ) : (
              <button
                onClick={handleTitleClick}
                title={diagramTitle}
                // A button sizes to its content, and a flex item will not shrink below
                // its text, so without both min-w-0s the title overflows the 240px
                // column and runs under the controls beside it (#563).
                className="flex w-full min-w-0 items-center gap-2 group text-left"
              >
                <h1 className="min-w-0 font-semibold truncate">{diagramTitle}</h1>
                {canEdit && (
                  <Pencil className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity shrink-0" />
                )}
              </button>
            )}
            <p className="text-xs text-muted-foreground truncate" data-testid="diagram-context">
              {threatModel?.name ? `${threatModel.name}` : t('dfdEditorContent.diagram')}
              {blueprintContextLabel ? ` / ${blueprintContextLabel}` : ''}
            </p>
          </div>

          {canEdit && (
            <>
          {/* Canvas tools (from toolbar) */}
          <div className="hidden xl:flex items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={undo} disabled={!canUndo} aria-label={t('dfdEditorContent.undo')}>
                  <Undo2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('dfdEditorContent.undoCtrlCmdZ')}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={redo} disabled={!canRedo} aria-label={t('dfdEditorContent.redo')}>
                  <Redo2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('dfdEditorContent.redoCtrlCmdShiftZ')}</TooltipContent>
            </Tooltip>
          </div>

          <div className="hidden xl:block">
            <Select
              value={notationStyle}
              onValueChange={(value) => handleNotationChange(value as DFDNotationStyle)}
            >
              <SelectTrigger className="h-8 w-[140px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dfd3">{t('dfdEditorContent.dfd3')}</SelectItem>
                <SelectItem value="yourdon">{t('dfdEditorContent.yourdon')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
            </>
          )}

          {/* Flow type filter: untick a type and its flows are not drawn; nothing is deleted */}
          <div className="hidden xl:block">
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={isFlowFilterActive(visibleFlowTypes) ? 'secondary' : 'ghost'}
                      size="sm"
                      className="h-8 gap-1.5 text-xs max-w-[220px]"
                      aria-label={t('dfdEditorContent.showFlows')}
                      data-testid="flow-type-filter"
                    >
                      <Eye className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t('dfdEditorContent.showFlowsOfTypes', { describeVisibleFlowTypes: describeVisibleFlowTypes(visibleFlowTypes) })}</span>
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('dfdEditorContent.chooseWhichFlowTypesAreDrawn')}</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuLabel className="text-xs text-muted-foreground">{t('dfdEditorContent.flowTypes')}</DropdownMenuLabel>
                {FLOW_TYPES.map((entry) => (
                  <DropdownMenuCheckboxItem
                    key={entry.value}
                    checked={isFlowTypeVisible(entry.value, visibleFlowTypes)}
                    onCheckedChange={() => handleToggleFlowType(entry.value)}
                    onSelect={(event) => event.preventDefault()}
                  >
                    {entry.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleShowAllFlowTypes} disabled={!isFlowFilterActive(visibleFlowTypes)}>
                  {t('dfdEditorContent.showAllFlows')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="hidden xl:block">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={t('dfdEditorContent.keyboardShortcuts')}
                  onClick={() => setShortcutsOpen(true)}
                >
                  <HelpCircle className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('dfdEditorContent.keyboardShortcutsHint')}</TooltipContent>
            </Tooltip>
          </div>

          <Separator orientation="vertical" className="hidden xl:block h-6" />

          {canEdit && (
            <>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => setShowTemplates(true)}
              >
                <LayoutTemplate className="h-4 w-4" />
                <span className="hidden xl:inline">{t('dfdEditorContent.templates')}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('dfdEditorContent.browseAndInsertPreBuiltDiagram')}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn('gap-2', !aiAvailable && 'text-muted-foreground')}
                onClick={aiAvailable ? () => setShowGenerateDFD(true) : () => navigate(AI_PROVIDER_SETTINGS_PATH)}
              >
                <OwlMark className="h-4 w-4" />
                <span className="hidden xl:inline">{t('dfdEditorContent.generate')}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {aiAvailable ? t('dfdEditorContent.generateADiagramWithAi') : t('dfdEditorContent.setUpAnAiProviderTo')}
            </TooltipContent>
          </Tooltip>
            </>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="gap-2"
                onClick={() => setExportDialogOpen(true)}
              >
                <ImageDown className="h-4 w-4" />
                <span className="hidden xl:inline">{t('dfdEditorContent.exportImage')}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{t('dfdEditorContent.downloadDiagramAsPngOrSvg')}</TooltipContent>
          </Tooltip>

          {/* Overflow menu for narrow viewports */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="xl:hidden h-8 w-8" aria-label={t('dfdEditorContent.moreOptions')}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {canEdit && (
                <>
              <DropdownMenuItem onClick={undo} disabled={!canUndo}>
                <Undo2 className="h-4 w-4 mr-2" />
                {t('dfdEditorContent.undo')}
                <DropdownMenuShortcut>⌘Z</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={redo} disabled={!canRedo}>
                <Redo2 className="h-4 w-4 mr-2" />
                {t('dfdEditorContent.redo')}
                <DropdownMenuShortcut>⇧⌘Z</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t('dfdEditorContent.notation')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={notationStyle} onValueChange={(value) => handleNotationChange(value as DFDNotationStyle)}>
                <DropdownMenuRadioItem value="dfd3">{t('dfdEditorContent.dfd3')}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="yourdon">{t('dfdEditorContent.yourdon')}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel className="text-xs text-muted-foreground">{t('dfdEditorContent.showFlows')}</DropdownMenuLabel>
              {FLOW_TYPES.map((entry) => (
                <DropdownMenuCheckboxItem
                  key={entry.value}
                  checked={isFlowTypeVisible(entry.value, visibleFlowTypes)}
                  onCheckedChange={() => handleToggleFlowType(entry.value)}
                  onSelect={(event) => event.preventDefault()}
                >
                  {entry.label}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShortcutsOpen(true)}>
                <HelpCircle className="h-4 w-4 mr-2" />
                {t('dfdEditorContent.keyboardShortcuts')}
              </DropdownMenuItem>
              {canEdit && (
                <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => setShowDeleteDialog(true)}
                className="text-red-600 focus:text-red-600 dark:text-red-400 dark:focus:text-red-400"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {t('dfdEditorContent.deleteDiagram')}
              </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Right-aligned items */}
          <div className="flex items-center gap-2 ml-auto shrink-0">
            {canEdit ? (
              <>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : hasUnsavedChanges ? (
                    <div className="h-2 w-2 rounded-full bg-yellow-500" />
                  ) : (
                    <Clock className="h-4 w-4" />
                  )}
                  <span className="hidden xl:inline">
                    {isSaving
                      ? t('common:saving')
                      : hasUnsavedChanges
                      ? t('dfdEditorContent.unsavedChanges')
                      : formatLastSaved(lastSaved)}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                {hasUnsavedChanges
                  ? t('dfdEditorContent.youHaveUnsavedChangesPressCmd')
                  : t('dfdEditorContent.lastSaved', { dateTime: formatDateTime(lastSaved) || t('dfdEditorContent.never') })}
              </TooltipContent>
            </Tooltip>

            <Button
              size="sm"
              variant="outline"
              onClick={() => saveNow(notationStyle)}
              disabled={isSaving || !hasUnsavedChanges}
            >
              <Save className="h-4 w-4 mr-2" />
              {t('common:save')}
            </Button>
              </>
            ) : (
              threatModel && <span className="text-sm text-muted-foreground">{t('dfdEditorContent.readOnly')}</span>
            )}

            <Button
              size="sm"
              onClick={async () => {
                if (hasUnsavedChanges) {
                  await saveNow(notationStyle)
                }
                // The analysis screen starts on what is selected here (router state, not a URL parameter).
                const selectedCanvasElementId = currentSelectedNode?.id ?? currentSelectedEdge?.id
                navigate(`/threat-models/${threatModelId}/threat-analysis/components`, {
                  state: selectedCanvasElementId ? { analysisCanvasElementId: selectedCanvasElementId } : undefined,
                })
              }}
            >
              <ShieldAlert className="h-4 w-4 mr-2" />
              {t('dfdEditorContent.analyzeThreats')}
            </Button>

            {canEdit && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowDeleteDialog(true)}
              className="hidden xl:inline-flex text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-950"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              {t('common:delete')}
            </Button>
            )}
          </div>
        </div>
      </TooltipProvider>

      {/* Reference diagram banner */}
      {diagram && !diagram.isPrimary && (
        <div className="flex items-center gap-2 px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-800 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-200 text-sm">
          <Info className="h-4 w-4 shrink-0" />
          <span>
            {t('dfdEditorContent.thisIsAReferenceDiagramComponents')}
          </span>
        </div>
      )}

      <div className="relative flex flex-1 overflow-hidden">
        {/* Component Panel */}
        {canEdit && showComponentPanel && viewMode === '2d' && (
          <ComponentPanel
            threatModelId={threatModelId}
            onClose={() => setShowComponentPanel(false)}
            connectionMode={connectionMode}
            onConnectionModeChange={handleConnectionModeChange}
            boundaryMode={boundaryMode}
            onBoundaryModeChange={handleBoundaryModeChange}
            getCanvasCenterPosition={getCanvasCenterPosition}
            notationStyle={notationStyle}
          />
        )}
        {/* Canvas */}
        <div className="relative flex flex-1 overflow-hidden">
        <ViewModeToggle mode={viewMode} onChange={setViewMode} showCastle={castleShown} />
        {/* The 3D view lies over the 2D canvas, which stays mounted so its viewport and state survive. */}
        {viewMode !== '2d' && (
          <div className="absolute inset-0 z-10 bg-background">
            <TerrainExplorer view={viewMode} nodes={nodes} edges={edges} threats={terrainThreats} selected={terrainSelection} onSelect={selectInTerrain} onEditIn2D={handleEditIn2D} />
          </div>
        )}
        <div className={`flex-1 ${connectionMode ? 'connection-mode' : ''}`} ref={reactFlowWrapper} onMouseMove={handleMouseMove} onDragOver={canEdit ? handleDragOver : undefined} onDrop={canEdit ? handleDrop : undefined}>
          <DFDNotationProvider notationStyle={notationStyle} visibleFlowTypes={visibleFlowTypes}>
            <ReactFlow
              ariaLabelConfig={canvasLabels()}
              className="dfd-canvas"
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={handleConnect}
              onReconnect={handleReconnect}
              nodesDraggable={canEdit}
              nodesConnectable={canEdit}
              edgesReconnectable={canEdit}
              onNodeClick={handleNodeClick}
              onNodeDoubleClick={handleNodeDoubleClick}
              onEdgeClick={handleEdgeClick}
              onEdgeDoubleClick={handleEdgeDoubleClick}
              onPaneClick={handlePaneClick}
              onNodeDragStop={handleNodeDragStop}
              nodeTypes={canvasNodeTypes}
              edgeTypes={canvasEdgeTypes}
              connectionMode={ConnectionMode.Loose}
              defaultEdgeOptions={{
                type: 'dataFlow',
                animated: true,
              }}
              fitView
              fitViewOptions={fitViewOptions}
              selectionOnDrag
              panOnDrag={[1, 2]}
              panOnScroll
              snapToGrid
              snapGrid={[15, 15]}
              minZoom={0.1}
              maxZoom={4}
              deleteKeyCode={null}
            >
              <CanvasOverlays
                viewportX={viewportX}
                viewportY={viewportY}
                zoom={zoom}
                connectionMode={connectionMode}
                connectionSourceId={connectionSourceId}
                connectionSourcePosition={connectionSourcePosition}
                mousePosition={mousePosition}
                boundaryMode={boundaryMode}
                boundarySourceId={boundarySourceId}
                boundarySourceZoneInfo={boundarySourceZoneInfo}
              />
              <Background gap={15} size={1} />
              <Controls />

            </ReactFlow>
          </DFDNotationProvider>
        </div>
        </div>

        {/* Edit Panel */}
        <EditPanelSlot mode={viewMode}>
          {!canEdit && (currentSelectedNode || currentSelectedEdge) && (
            <ShapePanel
              shape={(currentSelectedNode ?? currentSelectedEdge)!}
              onClose={handleDeselect}
            >
              {threatSection}
            </ShapePanel>
          )}
          {canEdit && currentSelectedNode && (
            <NodeEditPanel
              node={currentSelectedNode}
              onClose={() => setSelectedNode(null)}
              threatModelId={threatModelId}
              renderExtra={threatSection}
            />
          )}
          {canEdit && currentSelectedEdge?.type === 'dataFlow' && (
            <EdgeEditPanel
              edge={currentSelectedEdge as DataFlowEdge}
              onClose={() => setSelectedEdge(null)}
              threatModelId={threatModelId}
              renderExtra={threatSection}
            />
          )}
          {canEdit && currentSelectedEdge?.type === 'trustBoundary' && (
            <TrustBoundaryEdgeEditPanel
              edge={currentSelectedEdge as TrustBoundaryEdge}
              onClose={() => setSelectedEdge(null)}
              renderExtra={threatSection}
            />
          )}
        </EditPanelSlot>
      </div>

      {/* Template Browser Dialog */}
      {showTemplates && (
        <TemplateBrowser
          open={showTemplates}
          onOpenChange={setShowTemplates}
          onInsert={handleInsertTemplate}
          threatModelId={threatModelId}
        />
      )}

      {/* Generate DFD Dialog */}
      <GenerateDFDDialog
        open={showGenerateDFD}
        onOpenChange={setShowGenerateDFD}
        threatModelId={threatModelId}
        onInsert={handleInsertTemplate}
      />

      {/* Delete DFD Dialog */}
      <DeleteDFDDialog
        dfdId={diagramId ?? null}
        dfdName={diagramTitle}
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        onConfirm={handleConfirmDelete}
        isDeleting={deleteDFDMutation.isPending}
      />

      {/* Export Image Dialog */}
      <ExportImageDialog
        open={exportDialogOpen}
        onOpenChange={setExportDialogOpen}
        onExport={handleExportImage}
      />

      {/* Keyboard Shortcuts Dialog */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('dfdEditorContent.keyboardShortcuts')}</DialogTitle>
            <DialogDescription>{t('dfdEditorContent.shortcutsAreActiveWhenTheCanvas')}</DialogDescription>
          </DialogHeader>
          <div className="divide-y rounded-md border">
            {[
              [t('dfdEditorContent.ctrlCmdS'), t('dfdEditorContent.saveTheDiagram')],
              [t('dfdEditorContent.ctrlCmdZ'), t('dfdEditorContent.undoTheLastChange')],
              [t('dfdEditorContent.ctrlCmdShiftZOrCtrl'), t('dfdEditorContent.redoTheLastUndoneChange')],
              [t('dfdEditorContent.ctrlCmdA'), t('dfdEditorContent.selectAllNodesAndEdges')],
              [t('dfdEditorContent.ctrlCmdC'), t('dfdEditorContent.copySelectedNodes')],
              [t('dfdEditorContent.ctrlCmdV'), t('dfdEditorContent.pasteCopiedNodesOrClipboardText')],
              [t('dfdEditorContent.ctrlCmdD'), t('dfdEditorContent.duplicateSelectedNodes')],
              [t('dfdEditorContent.deleteBackspace'), t('dfdEditorContent.deleteSelectedNodesOrEdges')],
              [t('dfdEditorContent.escape'), t('dfdEditorContent.deselectAndCancelTheActive')],
            ].map(([shortcut, description]) => (
              <div key={shortcut} className="flex items-center justify-between gap-4 px-3 py-2 text-sm">
                <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs whitespace-nowrap">{shortcut}</kbd>
                <span className="text-right text-muted-foreground">{description}</span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function DFDEditor() {
  return (
    <ReactFlowProvider>
      <DFDEditorContent />
    </ReactFlowProvider>
  )
}
