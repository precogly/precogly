import { getBezierPath, type Edge, type GetBezierPathParams } from '@xyflow/react'

/**
 * How far each of two opposite flows moves off their shared line at its
 * middle, so that their labels fit side by side. Labels are wider than tall,
 * so flows that run up and down need more room.
 */
const SHIFT_X = 60
const SHIFT_Y = 40

/** The middle of a cubic curve follows its two control points for three quarters. */
const MIDDLE_SHARE = 0.75

interface Point {
  x: number
  y: number
}

export type FlowEnds = Pick<Edge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>

/** `left-source` and `left-target` are the same place on a node. */
function handleSide(handleId: string | null | undefined): string {
  return handleId?.replace(/-(source|target)$/, '') ?? ''
}

/** True if the two flows run between the same two places in opposite directions. */
export function isReverseFlow(flow: FlowEnds, other: FlowEnds): boolean {
  return (
    flow.source !== flow.target &&
    flow.source === other.target &&
    flow.target === other.source &&
    handleSide(flow.sourceHandle) === handleSide(other.targetHandle) &&
    handleSide(flow.targetHandle) === handleSide(other.sourceHandle)
  )
}

/** How far the middle of a flow moves to its own right. Opposite flows so move apart. */
export function getFlowShift(sourceX: number, sourceY: number, targetX: number, targetY: number): Point {
  const dx = targetX - sourceX
  const dy = targetY - sourceY
  const length = Math.hypot(dx, dy)
  if (length === 0) return { x: 0, y: 0 }
  return { x: (-dy / length) * SHIFT_X, y: (dx / length) * SHIFT_Y }
}

/** `getBezierPath`, with the middle of the curve moved by `shift`. The ends stay in place. */
export function getBentPath(
  params: GetBezierPathParams,
  shift: Point
): [path: string, labelX: number, labelY: number] {
  const [path, labelX, labelY] = getBezierPath(params)
  if (shift.x === 0 && shift.y === 0) return [path, labelX, labelY]

  const { sourceX, sourceY, targetX, targetY } = params
  const x = shift.x / MIDDLE_SHARE
  const y = shift.y / MIDDLE_SHARE
  // Move the whole curve, keep its control points, and put the ends back.
  const [movedPath] = getBezierPath({
    ...params,
    sourceX: sourceX + x,
    sourceY: sourceY + y,
    targetX: targetX + x,
    targetY: targetY + y,
  })
  const [, sourceControl, targetControl] = movedPath.split(/ C?/)
  return [
    `M${sourceX},${sourceY} C${sourceControl} ${targetControl} ${targetX},${targetY}`,
    labelX + shift.x,
    labelY + shift.y,
  ]
}
