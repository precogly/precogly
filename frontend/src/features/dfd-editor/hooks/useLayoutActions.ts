import { useMemo } from 'react'
import type { DiagramEdge, DiagramNode } from '../types'
import { alignNodes, distributeNodes, type Alignment, type DistributionAxis } from '../lib/arrange'
import type { AutoLayoutId } from '../lib/auto-layout'
import { useAutoLayout } from './useAutoLayout'
import { useParentRelationships } from './useParentRelationships'

interface UseLayoutActionsOptions {
  setNodes: React.Dispatch<React.SetStateAction<DiagramNode[]>>
  setEdges: React.Dispatch<React.SetStateAction<DiagramEdge[]>>
  /** Store the diagram as it is now, so that one undo reverts the change. */
  recordHistory: () => void
}

export interface LayoutActions {
  autoLayout: (id: AutoLayoutId) => void
  align: (alignment: Alignment) => void
  distribute: (axis: DistributionAxis) => void
}

/** Everything the Layout menu can do. Call inside a ReactFlowProvider. */
export function useLayoutActions({ setNodes, setEdges, recordHistory }: UseLayoutActionsOptions): LayoutActions {
  const autoLayout = useAutoLayout({ setNodes, setEdges, recordHistory })
  const { updateParentRelationships } = useParentRelationships()

  return useMemo(() => {
    const move = (change: (nodes: DiagramNode[]) => DiagramNode[]) => {
      recordHistory()
      setNodes(change)
      // As after a drag: an element that left its zone, or entered one, changes parent.
      updateParentRelationships([], setNodes)
    }
    return {
      autoLayout,
      align: (alignment) => move((nodes) => alignNodes(nodes, alignment)),
      distribute: (axis) => move((nodes) => distributeNodes(nodes, axis)),
    }
  }, [autoLayout, recordHistory, setNodes, updateParentRelationships])
}
