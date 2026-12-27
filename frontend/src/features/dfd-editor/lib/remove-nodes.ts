import type { DiagramNode } from '../types'

/**
 * Remove nodes from the canvas. What a removed container held moves to the
 * nearest container that stays, or to the canvas, without changing place.
 */
export function removeNodes(nodes: DiagramNode[], removedIds: ReadonlySet<string>): DiagramNode[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))

  return nodes
    .filter((node) => !removedIds.has(node.id))
    .map((node) => {
      if (!node.parentId || !removedIds.has(node.parentId)) return node

      // Positions are relative to the parent, so add the offset of each removed ancestor.
      let { x, y } = node.position
      let parentId: string | undefined = node.parentId
      while (parentId && removedIds.has(parentId)) {
        const parent = nodesById.get(parentId)
        x += parent?.position.x ?? 0
        y += parent?.position.y ?? 0
        parentId = parent?.parentId
      }
      return { ...node, parentId, position: { x, y } }
    })
}
