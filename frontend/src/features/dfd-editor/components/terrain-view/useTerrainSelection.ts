import { useCallback, useMemo } from 'react'
import { useStoreApi } from '@xyflow/react'
import type { DiagramEdge, DiagramNode } from '../../types'
import type { TerrainSelection } from './TerrainView'
import { useFocusInCanvas } from './useFocusInCanvas'

interface UseTerrainSelectionOptions {
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  selectedNode: DiagramNode | null
  selectedEdge: DiagramEdge | null
  setSelectedNode: (node: DiagramNode | null) => void
  setSelectedEdge: (edge: DiagramEdge | null) => void
}

/**
 * Lets the 3D view share the editor's selection, so picking an element there
 * opens the same edit panel as in 2D. The hidden 2D canvas gets the same
 * selection: back in 2D, Delete then acts on what the panel shows. Call inside
 * a ReactFlowProvider.
 */
export function useTerrainSelection({
  nodes,
  edges,
  selectedNode,
  selectedEdge,
  setSelectedNode,
  setSelectedEdge,
}: UseTerrainSelectionOptions) {
  const canvas = useStoreApi()
  const focusInCanvas = useFocusInCanvas(nodes, edges)

  const selection = useMemo<TerrainSelection | null>(() => {
    if (selectedNode) {
      const isZone = selectedNode.type === 'trustZone' || selectedNode.type === 'systemScope'
      return { id: selectedNode.id, kind: isZone ? 'zone' : 'component' }
    }
    return selectedEdge?.type === 'dataFlow' ? { id: selectedEdge.id, kind: 'flow' } : null
  }, [selectedNode, selectedEdge])

  const select = useCallback(
    (next: TerrainSelection | null) => {
      const isFlow = next?.kind === 'flow'
      setSelectedNode((!isFlow && nodes.find((node) => node.id === next?.id)) || null)
      setSelectedEdge((isFlow && edges.find((edge) => edge.id === next.id)) || null)
      const { addSelectedNodes, addSelectedEdges, unselectNodesAndEdges } = canvas.getState()
      if (!next) unselectNodesAndEdges()
      else if (isFlow) addSelectedEdges([next.id])
      else addSelectedNodes([next.id])
    },
    [nodes, edges, setSelectedNode, setSelectedEdge, canvas]
  )

  return { selection, select, focusInCanvas }
}
