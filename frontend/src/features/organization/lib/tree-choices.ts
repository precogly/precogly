/** What the forms of the two trees may offer. */

import { idsBelow, treeRows, typesAllowedUnder, type TreeNode, type TreeRow } from '@/lib/tree'
import type { NodeType } from '@/features/organization/types/organization'

export interface TypedNode extends TreeNode {
  type: number | null
}

/** The type of the node, or of the closest typed node above it. */
export function nearestTypeId(nodes: TypedNode[], nodeId: number | null): number | null {
  let current = nodes.find((node) => node.id === nodeId)
  while (current) {
    if (current.type !== null) return current.type
    const parentId: number | null = current.parent
    current = nodes.find((node) => node.id === parentId)
  }
  return null
}

export function typesUnderParent(
  types: NodeType[],
  nodes: TypedNode[],
  parentId: number | null
): NodeType[] {
  return typesAllowedUnder(types, nearestTypeId(nodes, parentId))
}

/** The type a new node under this parent starts with: the next one down, or the
 * parent's own when that is the last and can contain itself. */
export function firstTypeUnder(
  types: NodeType[],
  nodes: TypedNode[],
  parentId: number | null
): number | null {
  const parentTypeId = nearestTypeId(nodes, parentId)
  const allowed = typesAllowedUnder(types, parentTypeId)
  return (allowed.find((type) => type.id !== parentTypeId) ?? allowed[0])?.id ?? null
}

/**
 * Where a node can go: not itself or anything below it, and only where its type
 * is allowed. A node without an id is one being added.
 */
export function parentChoices<Node extends TypedNode>(
  nodes: Node[],
  types: NodeType[],
  moved?: { id?: number; type: number | null }
): TreeRow<Node>[] {
  const excluded = moved?.id ? idsBelow(nodes, moved.id) : new Set<number>()
  return treeRows(nodes).filter(({ node }) => {
    if (excluded.has(node.id)) return false
    if (!moved || moved.type === null) return true
    return typesUnderParent(types, nodes, node.id).some((type) => type.id === moved.type)
  })
}

/** A copy of the list with one entry moved up (-1) or down (+1). */
export function movedBy<Entry>(entries: Entry[], index: number, step: -1 | 1): Entry[] {
  const target = index + step
  if (target < 0 || target >= entries.length) return entries
  const next = [...entries]
  next[index] = entries[target]
  next[target] = entries[index]
  return next
}

/** "cards, names,  cards" becomes ["cards", "names"]. */
export function wordsFrom(text: string): string[] {
  const words = text.split(',').map((word) => word.trim())
  return [...new Set(words.filter(Boolean))]
}
