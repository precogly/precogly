import { treeRows, type TreeNode, type TreeRow } from '@/lib/tree'

export interface ItemRow<Node extends TreeNode> extends TreeRow<Node> {
  hasChildren: boolean
}

function matchesWithParents<Node extends TreeNode>(nodes: Node[], search: string): Node[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const keptIds = new Set<number>()
  for (const node of nodes) {
    if (!node.name.toLowerCase().includes(search)) continue
    let current: Node | undefined = node
    while (current && !keptIds.has(current.id)) {
      keptIds.add(current.id)
      current = current.parent === null ? undefined : nodeById.get(current.parent)
    }
  }
  return nodes.filter((node) => keptIds.has(node.id))
}

/**
 * The rows to show. A search keeps the matches and the items above them, all
 * open; without one, the rows under a collapsed item are left out.
 */
export function itemRows<Node extends TreeNode>(
  nodes: Node[],
  search: string,
  collapsedIds: ReadonlySet<number>
): ItemRow<Node>[] {
  const wanted = search.trim().toLowerCase()
  const allRows = treeRows(wanted ? matchesWithParents(nodes, wanted) : nodes)
  const rows: ItemRow<Node>[] = []
  let collapsedDepth: number | null = null
  allRows.forEach((row, index) => {
    if (collapsedDepth !== null && row.depth > collapsedDepth) return
    collapsedDepth = !wanted && collapsedIds.has(row.node.id) ? row.depth : null
    const hasChildren = (allRows[index + 1]?.depth ?? 0) > row.depth
    rows.push({ ...row, hasChildren })
  })
  return rows
}
