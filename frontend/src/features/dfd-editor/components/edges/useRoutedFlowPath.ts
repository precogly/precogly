import { useMemo } from 'react'
import { Position, useNodes, type Node } from '@xyflow/react'
import {
  routeFlow,
  routeMidpoint,
  routePath,
  type RouteRect,
  type RouteSide,
} from '../../lib/flow-routing'

/** Fallback size for a node React Flow has not measured yet. */
const DEFAULT_WIDTH = 180
const DEFAULT_HEIGHT = 80

const SIDES: Record<Position, RouteSide> = {
  [Position.Left]: 'left',
  [Position.Right]: 'right',
  [Position.Top]: 'top',
  [Position.Bottom]: 'bottom',
}

function sizeOf(node: Node): { width: number; height: number } {
  const styleWidth = typeof node.style?.width === 'number' ? node.style.width : undefined
  const styleHeight = typeof node.style?.height === 'number' ? node.style.height : undefined
  return {
    width: node.measured?.width ?? node.width ?? styleWidth ?? DEFAULT_WIDTH,
    height: node.measured?.height ?? node.height ?? styleHeight ?? DEFAULT_HEIGHT,
  }
}

/**
 * Every node's box in canvas coordinates. A child's position is relative to
 * its parent, so a node inside a zone adds up the chain.
 */
function absoluteRects(nodes: Node[]): Map<string, RouteRect> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const rects = new Map<string, RouteRect>()
  const resolve = (node: Node, seen: Set<string>): RouteRect => {
    const known = rects.get(node.id)
    if (known) return known
    const { width, height } = sizeOf(node)
    const parent = node.parentId && !seen.has(node.parentId) ? byId.get(node.parentId) : undefined
    const origin = parent ? resolve(parent, new Set([...seen, node.id])) : { x: 0, y: 0 }
    const rect = { x: origin.x + node.position.x, y: origin.y + node.position.y, width, height }
    rects.set(node.id, rect)
    return rect
  }
  for (const node of nodes) resolve(node, new Set([node.id]))
  return rects
}

function ancestorIds(nodes: Node[], nodeId: string): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const ids: string[] = []
  let current = byId.get(nodeId)
  while (current?.parentId) {
    ids.push(current.parentId)
    current = byId.get(current.parentId)
  }
  return ids
}

export interface RoutedFlowInput {
  source: string
  target: string
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: Position
  targetPosition: Position
  /** Only an imported flow that had no clear pair of handles asks for a route. */
  enabled: boolean
}

/**
 * The path for a flow that has to go around the boxes in its way, as
 * ``[path, labelX, labelY]``, or null when the flow is not routed or no route
 * avoids every box (the caller then keeps the usual curve).
 */
export function useRoutedFlowPath(input: RoutedFlowInput): [string, number, number] | null {
  const nodes = useNodes()
  const { source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, enabled } = input
  return useMemo(() => {
    if (!enabled) return null
    const rects = absoluteRects(nodes)
    const sourceRect = rects.get(source)
    const targetRect = rects.get(target)
    if (!sourceRect || !targetRect) return null
    // A flow may cross the zones its own ends sit in; everything else is in the way.
    const skip = new Set([source, target, ...ancestorIds(nodes, source), ...ancestorIds(nodes, target)])
    const obstacles = [...rects].filter(([id]) => !skip.has(id)).map(([, rect]) => rect)
    const points = routeFlow(
      { x: sourceX, y: sourceY },
      SIDES[sourcePosition] ?? 'right',
      { x: targetX, y: targetY },
      SIDES[targetPosition] ?? 'left',
      obstacles,
      { keepClear: [sourceRect, targetRect] },
    )
    if (!points) return null
    const label = routeMidpoint(points)
    return [routePath(points), label.x, label.y]
  }, [nodes, enabled, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition])
}
