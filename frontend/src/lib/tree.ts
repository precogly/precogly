/** Trees that arrive as flat lists of rows with a `parent`: OUs and portfolio items. */

export interface TreeNode {
  id: number
  name: string
  parent: number | null
}

export interface TreeRow<Node extends TreeNode> {
  node: Node
  depth: number
}

/**
 * Parents before children, siblings by name. A node whose parent is not in the
 * list (the person can't reach it) starts at the left, like a root.
 */
export function treeRows<Node extends TreeNode>(nodes: Node[]): TreeRow<Node>[] {
  const ids = new Set(nodes.map((node) => node.id))
  const childrenOf = new Map<number | null, Node[]>()
  for (const node of nodes) {
    const parentId = node.parent !== null && ids.has(node.parent) ? node.parent : null
    childrenOf.set(parentId, [...(childrenOf.get(parentId) ?? []), node])
  }
  const rows: TreeRow<Node>[] = []
  const addChildren = (parentId: number | null, depth: number) => {
    const children = [...(childrenOf.get(parentId) ?? [])]
    children.sort((first, second) => first.name.localeCompare(second.name))
    for (const node of children) {
      rows.push({ node, depth })
      addChildren(node.id, depth + 1)
    }
  }
  addChildren(null, 0)
  return rows
}

/** The node and everything under it. */
export function idsBelow(nodes: TreeNode[], id: number): Set<number> {
  const found = new Set([id])
  const queue = [id]
  while (queue.length > 0) {
    const parentId = queue.pop()
    for (const node of nodes) {
      if (node.parent === parentId && !found.has(node.id)) {
        found.add(node.id)
        queue.push(node.id)
      }
    }
  }
  return found
}

export interface TypeRow {
  id?: number | null
  canNest: boolean
}

/**
 * The types allowed under a parent of `parentTypeId`, from the ordered list:
 * later ones, and the parent's own when it can contain itself.
 */
export function typesAllowedUnder<Type extends TypeRow>(
  types: Type[],
  parentTypeId: number | null
): Type[] {
  if (parentTypeId === null) return types
  const parentIndex = types.findIndex((type) => type.id === parentTypeId)
  return types.filter(
    (type, index) => index > parentIndex || (index === parentIndex && type.canNest)
  )
}
