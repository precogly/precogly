import { useCallback } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { DiagramEdge, DiagramNode } from '../../types'
import type { TerrainSelection } from './TerrainView'

/**
 * Pans the 2D canvas to an element picked in the 3D view and returns that
 * element, so the editor can open its edit panel. Call inside a
 * ReactFlowProvider.
 */
export function useFocusInCanvas(nodes: DiagramNode[], edges: DiagramEdge[]) {
  const { getInternalNode, getViewport, setCenter } = useReactFlow()

  return useCallback(
    (selection: TerrainSelection): { node?: DiagramNode; edge?: DiagramEdge } => {
      const centerOf = (nodeId: string) => {
        const internal = getInternalNode(nodeId)
        if (!internal) return null
        const { x, y } = internal.internals.positionAbsolute
        return { x: x + (internal.measured.width ?? 0) / 2, y: y + (internal.measured.height ?? 0) / 2 }
      }
      const zoom = Math.max(getViewport().zoom, 1)

      if (selection.kind === 'flow') {
        const edge = edges.find((candidate) => candidate.id === selection.id)
        if (!edge) return {}
        const a = centerOf(edge.source)
        const b = centerOf(edge.target)
        if (a && b) setCenter((a.x + b.x) / 2, (a.y + b.y) / 2, { zoom, duration: 400 })
        return { edge }
      }

      const node = nodes.find((candidate) => candidate.id === selection.id)
      if (!node) return {}
      const center = centerOf(node.id)
      if (center) setCenter(center.x, center.y, { zoom, duration: 400 })
      return { node }
    },
    [nodes, edges, getInternalNode, getViewport, setCenter]
  )
}
