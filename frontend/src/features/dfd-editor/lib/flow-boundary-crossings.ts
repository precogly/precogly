import type { Edge, Node } from '@xyflow/react'
import type { TrustBoundaryEdgeData } from '../types'

type NodeLookup = Map<string, Pick<Node, 'type' | 'parentId'>>

/**
 * The zones that enclose a node, nearest first, read the way diagram sync
 * stores them: a component's zone is its nearest zone ancestor, and a zone's
 * parent is the zone it sits in directly.
 */
function enclosingZones(nodeId: string, nodes: NodeLookup): string[] {
  const seen = new Set<string>()
  let id = nodes.get(nodeId)?.parentId
  while (id && !seen.has(id)) {
    seen.add(id)
    const node = nodes.get(id)
    if (!node || node.type === 'trustZone') break
    id = node.parentId
  }
  const chain: string[] = []
  while (id && nodes.get(id)?.type === 'trustZone' && !chain.includes(id)) {
    chain.push(id)
    id = nodes.get(id)?.parentId
  }
  return chain
}

/**
 * The boundaries a flow crosses: one end sits on one zone's side and the
 * other end on the other's. Same rule as `boundaries_crossed` in
 * backend/apps/diagrams/services.py (H19, R16), so moving a node within its
 * zone or rerouting the arrow never changes the answer.
 */
export function getCrossedBoundaries(
  flow: Edge,
  edges: Edge[],
  nodes: NodeLookup,
): Edge<TrustBoundaryEdgeData>[] {
  const source = enclosingZones(flow.source, nodes)
  const target = enclosingZones(flow.target, nodes)
  if (source.length === 0 || target.length === 0) return []
  const side = (chain: string[], boundary: Edge) =>
    chain.find((id) => id === boundary.source || id === boundary.target)
  return edges.filter((edge): edge is Edge<TrustBoundaryEdgeData> => {
    if (edge.type !== 'trustBoundary') return false
    const sourceSide = side(source, edge)
    const targetSide = side(target, edge)
    return sourceSide !== undefined && targetSide !== undefined && sourceSide !== targetSide
  })
}
