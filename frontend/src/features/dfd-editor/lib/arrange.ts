import { getAbsolutePosition } from '../hooks/useParentRelationships'
import type { DiagramNode } from '../types'
import { getSize, type Box } from './auto-layout'

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export type DistributionAxis = 'horizontal' | 'vertical'

export const MIN_NODES_TO_ALIGN = 2
export const MIN_NODES_TO_DISTRIBUTE = 3

/**
 * The selected nodes that move on their own. A node whose container is also
 * selected is left out, because it already moves along with that container.
 */
export function getArrangeableNodes(nodes: DiagramNode[]): DiagramNode[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const hasSelectedAncestor = (node: DiagramNode): boolean => {
    // An opened file can hold a cycle of parents, so never visit one twice.
    const visited = new Set<string>()
    let parent = node.parentId ? nodesById.get(node.parentId) : undefined
    while (parent && !visited.has(parent.id)) {
      if (parent.selected) return true
      visited.add(parent.id)
      parent = parent.parentId ? nodesById.get(parent.parentId) : undefined
    }
    return false
  }
  return nodes.filter((node) => node.selected && !hasSelectedAncestor(node))
}

/** The boxes of the arrangeable nodes on the canvas, whatever container each node is in. */
function getBoxes(nodes: DiagramNode[]): { id: string; box: Box }[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  return getArrangeableNodes(nodes).map((node) => ({
    id: node.id,
    box: { ...getAbsolutePosition(node, nodesById), ...getSize(node) },
  }))
}

function moveNodes(nodes: DiagramNode[], moves: Map<string, { dx?: number; dy?: number }>): DiagramNode[] {
  return nodes.map((node) => {
    const { dx = 0, dy = 0 } = moves.get(node.id) ?? {}
    if (dx === 0 && dy === 0) return node
    return { ...node, position: { x: node.position.x + dx, y: node.position.y + dy } }
  })
}

/** Line the selected nodes up with an edge or the middle of the area they cover. */
export function alignNodes(nodes: DiagramNode[], alignment: Alignment): DiagramNode[] {
  const selected = getBoxes(nodes)
  if (selected.length < MIN_NODES_TO_ALIGN) return nodes

  const left = Math.min(...selected.map(({ box }) => box.x))
  const top = Math.min(...selected.map(({ box }) => box.y))
  const right = Math.max(...selected.map(({ box }) => box.x + box.width))
  const bottom = Math.max(...selected.map(({ box }) => box.y + box.height))

  const getMove: Record<Alignment, (box: Box) => { dx?: number; dy?: number }> = {
    left: (box) => ({ dx: left - box.x }),
    center: (box) => ({ dx: (left + right - box.width) / 2 - box.x }),
    right: (box) => ({ dx: right - box.width - box.x }),
    top: (box) => ({ dy: top - box.y }),
    middle: (box) => ({ dy: (top + bottom - box.height) / 2 - box.y }),
    bottom: (box) => ({ dy: bottom - box.height - box.y }),
  }
  return moveNodes(nodes, new Map(selected.map(({ id, box }) => [id, getMove[alignment](box)])))
}

/** Make the gaps between the selected nodes equal. The two outer nodes stay in place. */
export function distributeNodes(nodes: DiagramNode[], axis: DistributionAxis): DiagramNode[] {
  const items = getBoxes(nodes)
    .map(({ id, box }) =>
      axis === 'horizontal' ? { id, start: box.x, size: box.width } : { id, start: box.y, size: box.height }
    )
    .sort((a, b) => a.start + a.size / 2 - b.start - b.size / 2)
  if (items.length < MIN_NODES_TO_DISTRIBUTE) return nodes

  const last = items[items.length - 1]
  const totalSize = items.reduce((sum, item) => sum + item.size, 0)
  const gap = (last.start + last.size - items[0].start - totalSize) / (items.length - 1)

  const moves = new Map<string, { dx?: number; dy?: number }>()
  let next = items[0].start
  for (const { id, start, size } of items) {
    moves.set(id, axis === 'horizontal' ? { dx: next - start } : { dy: next - start })
    next += size + gap
  }
  return moveNodes(nodes, moves)
}
