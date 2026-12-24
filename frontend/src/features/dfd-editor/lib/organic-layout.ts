import type { ElementDefinition } from 'cytoscape'
import type { DiagramEdge, DiagramNode } from '../types'
import {
  getContainerMinWidth,
  getSize,
  getVisibleParentId,
  type Box,
  type DiagramLayout,
  type Side,
} from './auto-layout'

/** Room between a container's border and its contents, including the badges on the border. */
const CONTAINER_PADDING = 45
/** Gap between two connected elements: enough for a flow label. */
const FLOW_LENGTH = 150
/** Gap kept between two elements in the same container. */
const SIBLING_GAP = 40

async function loadCytoscape() {
  const [{ default: cytoscape }, { default: fcose }] = await Promise.all([
    import('cytoscape'),
    import('cytoscape-fcose'),
  ])
  cytoscape.use(fcose)
  return cytoscape
}

/** The sides that face each other when looking from the center of `from` to the center of `to`. */
export function facingSides(from: Box, to: Box): { source: Side; target: Side } {
  const dx = to.x + to.width / 2 - from.x - from.width / 2
  const dy = to.y + to.height / 2 - from.y - from.height / 2
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { source: 'right', target: 'left' } : { source: 'left', target: 'right' }
  }
  return dy >= 0 ? { source: 'bottom', target: 'top' } : { source: 'top', target: 'bottom' }
}

/**
 * Push overlapping boxes apart, each time along the axis that needs the
 * smallest move. Returns how far each box has to move.
 */
export function separate(boxes: Box[]): { dx: number; dy: number }[] {
  const moves = boxes.map(() => ({ dx: 0, dy: 0 }))
  for (let round = 0, hasOverlap = true; hasOverlap && round < 500; round++) {
    hasOverlap = false
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = { ...boxes[i], x: boxes[i].x + moves[i].dx, y: boxes[i].y + moves[i].dy }
        const b = { ...boxes[j], x: boxes[j].x + moves[j].dx, y: boxes[j].y + moves[j].dy }
        const dx = b.x + b.width / 2 - a.x - a.width / 2
        const dy = b.y + b.height / 2 - a.y - a.height / 2
        const overlapX = (a.width + b.width) / 2 + SIBLING_GAP - Math.abs(dx)
        const overlapY = (a.height + b.height) / 2 + SIBLING_GAP - Math.abs(dy)
        if (overlapX <= 0 || overlapY <= 0) continue

        hasOverlap = true
        // Whole pixels, so that rounding can never leave a sliver of overlap.
        if (overlapX < overlapY) {
          const push = Math.ceil(overlapX / 2) * (dx < 0 ? -1 : 1)
          moves[i].dx -= push
          moves[j].dx += push
        } else {
          const push = Math.ceil(overlapY / 2) * (dy < 0 ? -1 : 1)
          moves[i].dy -= push
          moves[j].dy += push
        }
      }
    }
  }
  return moves
}

/**
 * Organic layout: elements repel each other and flows pull them together
 * until the diagram balances. fCoSE does this for nested containers too. It
 * starts from a random arrangement, so every run gives a different result.
 */
export async function computeOrganicLayout(nodes: DiagramNode[], edges: DiagramEdge[]): Promise<DiagramLayout> {
  const cytoscape = await loadCytoscape()

  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const containerIds = new Set(nodes.map((node) => getVisibleParentId(node, nodesById)))
  const isInside = (id: string, containerId: string): boolean => {
    const parentId = getVisibleParentId(nodesById.get(id)!, nodesById)
    return parentId !== undefined && (parentId === containerId || isInside(parentId, containerId))
  }

  const flows = edges.filter(
    (edge) => edge.type !== 'trustBoundary' && nodesById.has(edge.source) && nodesById.has(edge.target)
  )
  const elements: ElementDefinition[] = [
    ...nodes.map((node) => ({
      data: { id: `n:${node.id}`, parent: prefixed(getVisibleParentId(node, nodesById)), ...getSize(node) },
    })),
    // A flow to itself or to its own container pulls nothing together.
    ...flows
      .filter(({ source, target }) => source !== target && !isInside(source, target) && !isInside(target, source))
      .map((edge) => ({ data: { id: `e:${edge.id}`, source: `n:${edge.source}`, target: `n:${edge.target}` } })),
  ]

  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    elements,
    style: [
      { selector: 'node', style: { shape: 'rectangle', width: 'data(width)', height: 'data(height)' } },
      { selector: ':parent', style: { padding: `${CONTAINER_PADDING}px` } },
    ],
  })
  try {
    const options = {
      name: 'fcose',
      quality: 'proof',
      animate: false,
      fit: false,
      packComponents: false,
      nodeSeparation: FLOW_LENGTH,
      idealEdgeLength: () => FLOW_LENGTH,
      nodeRepulsion: () => 20000,
      tilingPaddingHorizontal: 30,
      tilingPaddingVertical: 30,
    }
    cy.layout(options).run()

    const boxes: DiagramLayout['boxes'] = new Map()
    const childrenOf = (parentId: string | undefined) =>
      nodes.filter((node) => getVisibleParentId(node, nodesById) === parentId)
    const move = (node: DiagramNode, dx: number, dy: number) => {
      const box = boxes.get(node.id)!
      boxes.set(node.id, { ...box, x: box.x + dx, y: box.y + dy })
      childrenOf(node.id).forEach((child) => move(child, dx, dy))
    }
    // fCoSE can leave zones overlapping, so tidy up from the inside out and
    // wrap each container around its contents.
    const place = (parentId: string | undefined) => {
      const children = childrenOf(parentId)
      for (const child of children) {
        if (containerIds.has(child.id)) {
          place(child.id)
          boxes.set(child.id, wrap(childrenOf(child.id).map(({ id }) => boxes.get(id)!), getContainerMinWidth(child)))
        } else {
          const { x, y } = cy.getElementById(`n:${child.id}`).position()
          const { width, height } = getSize(child)
          boxes.set(child.id, { x: Math.round(x - width / 2), y: Math.round(y - height / 2), width, height })
        }
      }
      separate(children.map(({ id }) => boxes.get(id)!)).forEach(({ dx, dy }, index) => move(children[index], dx, dy))
    }
    place(undefined)

    const sides: DiagramLayout['sides'] = new Map(
      flows
        .filter(({ source, target }) => source !== target)
        .map((flow) => [flow.id, facingSides(boxes.get(flow.source)!, boxes.get(flow.target)!)])
    )
    return { boxes, sides }
  } finally {
    cy.destroy()
  }
}

/** The box of a container around `contents`, with the contents in the middle. */
function wrap(contents: Box[], minWidth: number): Box {
  const left = Math.min(...contents.map((box) => box.x))
  const top = Math.min(...contents.map((box) => box.y))
  const contentWidth = Math.max(...contents.map((box) => box.x + box.width)) - left
  const contentHeight = Math.max(...contents.map((box) => box.y + box.height)) - top
  const width = Math.max(contentWidth + 2 * CONTAINER_PADDING, minWidth)
  return {
    x: left - Math.floor((width - contentWidth) / 2),
    y: top - CONTAINER_PADDING,
    width,
    height: contentHeight + 2 * CONTAINER_PADDING,
  }
}

function prefixed(nodeId: string | undefined): string | undefined {
  return nodeId === undefined ? undefined : `n:${nodeId}`
}
