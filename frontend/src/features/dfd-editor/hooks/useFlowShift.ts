import { useCallback } from 'react'
import { useStore, type EdgeProps, type ReactFlowState } from '@xyflow/react'
import type { DataFlowEdgeData } from '../types'
import { useDFDNotation } from '../context/DFDNotationContext'
import { getFlowType } from '../lib/canvas-defaults'
import { getFlowShift, isReverseFlow } from '../lib/flow-bend'
import { isFlowTypeVisible } from '../lib/flow-visibility'

type FlowProps = Pick<
  EdgeProps,
  'source' | 'target' | 'sourceHandleId' | 'targetHandleId' | 'sourceX' | 'sourceY' | 'targetX' | 'targetY'
>

/**
 * How far the middle of a flow moves aside to make room for a visible flow
 * that runs the other way along the same line, such as a reply to a request.
 */
export function useFlowShift(flow: FlowProps): { x: number; y: number } {
  const { source, target, sourceHandleId: sourceHandle, targetHandleId: targetHandle } = flow
  const { visibleFlowTypes } = useDFDNotation()
  const hasReverseFlow = useStore(
    useCallback(
      (state: ReactFlowState) =>
        state.edges.some(
          (edge) =>
            edge.type === 'dataFlow' &&
            isReverseFlow({ source, target, sourceHandle, targetHandle }, edge) &&
            isFlowTypeVisible(getFlowType(edge.data as DataFlowEdgeData | undefined), visibleFlowTypes)
        ),
      [source, target, sourceHandle, targetHandle, visibleFlowTypes]
    )
  )
  return hasReverseFlow ? getFlowShift(flow.sourceX, flow.sourceY, flow.targetX, flow.targetY) : { x: 0, y: 0 }
}
