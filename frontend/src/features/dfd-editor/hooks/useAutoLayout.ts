import { useCallback, useRef } from 'react'
import { useReactFlow } from '@xyflow/react'
import { toast } from 'sonner'
import type { DiagramEdge, DiagramNode } from '../types'
import {
  AUTO_LAYOUTS,
  applyLayoutToEdges,
  applyLayoutToNodes,
  computeLayout,
  type AutoLayoutId,
} from '../lib/auto-layout'

interface UseAutoLayoutOptions {
  setNodes: React.Dispatch<React.SetStateAction<DiagramNode[]>>
  setEdges: React.Dispatch<React.SetStateAction<DiagramEdge[]>>
  /** Store the diagram as it is now, so that one undo reverts the layout. */
  recordHistory: () => void
}

/** Which nodes there are and how they nest: a layout only fits the structure it was made for. */
function getStructure(nodes: DiagramNode[]): string {
  return JSON.stringify(nodes.map((node) => [node.id, node.parentId]))
}

export function useAutoLayout({ setNodes, setEdges, recordHistory }: UseAutoLayoutOptions) {
  const { getNodes, getEdges, fitView } = useReactFlow<DiagramNode, DiagramEdge>()
  const isRunningRef = useRef(false)

  return useCallback(
    async (id: AutoLayoutId) => {
      const nodes = getNodes()
      if (isRunningRef.current || nodes.length === 0) return

      isRunningRef.current = true
      const name = AUTO_LAYOUTS.find((layout) => layout.id === id)?.name
      const toastId = toast.loading(`Applying ${name} layout...`)
      try {
        const layout = await computeLayout(id, nodes, getEdges())
        if (getStructure(getNodes()) !== getStructure(nodes)) {
          toast.info('The diagram changed, so the layout was not applied', { id: toastId })
          return
        }
        recordHistory()
        setNodes((current) => applyLayoutToNodes(current, layout))
        setEdges((current) => applyLayoutToEdges(current, nodes, layout))
        // Wait for the canvas to draw the new positions before fitting them,
        // clear of the 2D/3D switch at the top.
        const padding = { top: '70px', x: 0.05, bottom: 0.05 } as const
        requestAnimationFrame(() => fitView({ maxZoom: 0.75, duration: 300, padding }))
        toast.success(`${name} layout applied`, { id: toastId })
      } catch (error) {
        console.error('Auto layout failed', error)
        toast.error(`${name} layout failed`, { id: toastId })
      } finally {
        isRunningRef.current = false
      }
    },
    [getNodes, getEdges, fitView, setNodes, setEdges, recordHistory]
  )
}
