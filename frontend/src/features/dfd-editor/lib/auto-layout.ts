import type { CompileResponse, D2 } from '@d2lang/d2'
import type { DataFlowEdgeData, DiagramEdge, DiagramNode } from '../types'
import { getAuthentication, getFlowType, isAuthenticated } from './canvas-defaults'
import { showsFlowTypeChip } from './flow-visibility'
import { computeOrganicLayout, facingSides } from './organic-layout'

/**
 * Automatic layout of the canvas. D2 bundles three layout engines behind one
 * API, all of which understand nested containers, so the diagram is described
 * to D2 as bare boxes and the positions it returns are copied back. The
 * organic layout has its own engine, see organic-layout.ts.
 */
export type AutoLayoutId = 'elk' | 'tala' | 'dagre' | 'elk-down' | 'fcose'

/** How D2 makes a layout; the organic layout does not use D2. */
const D2_LAYOUTS: Record<Exclude<AutoLayoutId, 'fcose'>, { engine: 'elk' | 'tala' | 'dagre'; direction: Direction }> = {
  elk: { engine: 'elk', direction: 'right' },
  tala: { engine: 'tala', direction: 'right' },
  dagre: { engine: 'dagre', direction: 'right' },
  'elk-down': { engine: 'elk', direction: 'down' },
}

type Direction = 'right' | 'down'

/** The Layout menu lists these by name; Alt + `digit` is the shortcut. */
export const AUTO_LAYOUTS: { digit: string; id: AutoLayoutId; name: string; engine: string }[] = [
  { digit: '1', id: 'elk', name: 'Left to right', engine: 'ELK' },
  { digit: '2', id: 'tala', name: 'Compact', engine: 'TALA' },
  { digit: '3', id: 'dagre', name: 'Tree', engine: 'Dagre' },
  { digit: '4', id: 'elk-down', name: 'Top to bottom', engine: 'ELK' },
  { digit: '5', id: 'fcose', name: 'Organic', engine: 'fCoSE' },
]

/** Rows for the keyboard shortcut help. */
export const AUTO_LAYOUT_SHORTCUTS = AUTO_LAYOUTS.map(({ digit, name, engine }) => [
  `Alt/Option + ${digit}`,
  `Auto layout: ${name} (${engine})`,
])

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

export type Side = 'left' | 'right' | 'top' | 'bottom'

/** The canvas draws flow labels at 12px and wraps them at 240px. */
const LABEL_FONT_SIZE = 12
const LABEL_CHARS_PER_LINE = 36
/** Keeps a container wide enough for the type chip and trust level beside its name. */
const CONTAINER_LABEL_EXTRA_CHARS = 40

export function getSize(node: DiagramNode): { width: number; height: number } {
  return {
    width: toPixels(node.measured?.width ?? node.width ?? node.style?.width, 150),
    height: toPixels(node.measured?.height ?? node.height ?? node.style?.height, 70),
  }
}

/** An opened file can hold any value as a size; one bad size would spoil the whole layout. */
function toPixels(value: unknown, fallback: number): number {
  const pixels = Math.round(Number(value))
  return Number.isFinite(pixels) && pixels > 0 ? pixels : fallback
}

/** Wide enough for the badges on a container's top border. */
export function getContainerMinWidth(node: DiagramNode): number {
  return (node.data.label.length + CONTAINER_LABEL_EXTRA_CHARS) * 6
}

/** The parent, unless it is missing from the diagram. */
export function getVisibleParentId(node: DiagramNode, nodesById: Map<string, DiagramNode>): string | undefined {
  return node.parentId && nodesById.has(node.parentId) ? node.parentId : undefined
}

/** Filler as large as the text it stands for, so user text never needs escaping. */
function filler(lineLengths: number[]): string {
  return `"${lineLengths.map((length) => 'x'.repeat(length)).join('\\n')}"`
}

/** Room for everything DataFlowEdge stacks on a flow: label, chip and badges. */
function flowLabel(data: DataFlowEdgeData | undefined): string {
  const lines = (data?.label ?? '').split('\n').flatMap((line) => {
    const full = Array<number>(Math.floor(line.length / LABEL_CHARS_PER_LINE)).fill(LABEL_CHARS_PER_LINE)
    const rest = line.length % LABEL_CHARS_PER_LINE
    return rest > 0 ? [...full, rest] : full
  })
  // A badge row is about two text lines tall.
  const badgeRow = (length: number) => lines.push(length, length)
  if (showsFlowTypeChip(getFlowType(data))) badgeRow(8)
  if (data?.protocol) badgeRow(data.protocol.length + 5)
  if (data?.dataClassification?.length) badgeRow(20)
  if (data?.encrypted !== undefined || isAuthenticated(getAuthentication(data))) badgeRow(8)
  if (data?.crossesZoneId) badgeRow((data.crossesZoneLabel ?? 'Zone').length + 4)
  return filler(lines)
}

/** Describe the diagram as D2 source. `paths` gives the D2 id of each node. */
export function buildLayoutSource(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  direction: Direction = 'right'
): { source: string; paths: Map<string, string>; flows: DiagramEdge[] } {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const childrenByParent = new Map<string | undefined, DiagramNode[]>()
  for (const node of nodes) {
    const parentId = getVisibleParentId(node, nodesById)
    childrenByParent.set(parentId, [...(childrenByParent.get(parentId) ?? []), node])
  }

  const lines = [`direction: ${direction}`]
  const paths = new Map<string, string>()

  const addNodes = (parentId: string | undefined, prefix: string) => {
    for (const node of childrenByParent.get(parentId) ?? []) {
      const key = `n${paths.size}`
      paths.set(node.id, prefix + key)
      if (childrenByParent.has(node.id)) {
        // The engine sizes a container to fit its contents and its label.
        const label = filler([node.data.label.length + CONTAINER_LABEL_EXTRA_CHARS])
        lines.push(`${key}: ${label} {`, `style.font-size: ${LABEL_FONT_SIZE}`)
        addNodes(node.id, `${prefix}${key}.`)
        lines.push('}')
      } else {
        const { width, height } = getSize(node)
        lines.push(`${key}: "" { width: ${width}; height: ${height} }`)
      }
    }
  }
  addNodes(undefined, '')

  // Boundaries are drawn in the gap between two zones and need no route.
  const flows = edges.filter(
    (edge) => edge.type !== 'trustBoundary' && paths.has(edge.source) && paths.has(edge.target)
  )
  for (const flow of flows) {
    lines.push(
      `${paths.get(flow.source)} -> ${paths.get(flow.target)}: ` +
        `${flowLabel(flow.data as DataFlowEdgeData | undefined)} { style.font-size: ${LABEL_FONT_SIZE} }`
    )
  }

  return { source: lines.join('\n'), paths, flows }
}

/** The side of `box` that a route starts or ends on. */
export function nearestSide(point: Point, box: Box): Side {
  const distances: [Side, number][] = [
    ['left', Math.abs(point.x - box.x)],
    ['right', Math.abs(point.x - box.x - box.width)],
    ['top', Math.abs(point.y - box.y)],
    ['bottom', Math.abs(point.y - box.y - box.height)],
  ]
  return distances.reduce((best, entry) => (entry[1] < best[1] ? entry : best))[0]
}

/** True if `other` lies entirely behind the given side of `box`. */
function facesAway(side: Side, box: Box, other: Box): boolean {
  switch (side) {
    case 'left':
      return other.x >= box.x + box.width
    case 'right':
      return other.x + other.width <= box.x
    case 'top':
      return other.y >= box.y + box.height
    case 'bottom':
      return other.y + other.height <= box.y
  }
}

/**
 * The sides a flow connects to. The canvas draws a plain curve, not the
 * engine's route. A route that loops around its own box would become a curve
 * through that box, so such a flow gets the sides that face each other.
 */
export function flowSides(route: Point[], from: Box, to: Box): { source: Side; target: Side } {
  const source = nearestSide(route[0], from)
  const target = nearestSide(route[route.length - 1], to)
  return facesAway(source, from, to) || facesAway(target, to, from) ? facingSides(from, to) : { source, target }
}

/** Zones and system scopes have no named handles, so their flow ends stay as they are. */
function hasNamedHandles(node: DiagramNode | undefined): boolean {
  return node !== undefined && node.type !== 'trustZone' && node.type !== 'systemScope'
}

export interface DiagramLayout {
  boxes: Map<string, Box>
  /** The sides of the two nodes that each flow connects to. */
  sides: Map<string, { source: Side; target: Side }>
}

function readLayout(
  { diagram }: CompileResponse,
  { paths, flows }: ReturnType<typeof buildLayoutSource>
): DiagramLayout {
  const shapes = new Map(diagram.shapes.map((shape) => [shape.id, shape]))
  const boxes: DiagramLayout['boxes'] = new Map()
  for (const [nodeId, path] of paths) {
    const shape = shapes.get(path)
    if (!shape) throw new Error(`The layout has no position for node ${nodeId}`)
    boxes.set(nodeId, { x: shape.pos.x, y: shape.pos.y, width: shape.width, height: shape.height })
  }

  // D2 returns the connections in the order they were written.
  const sides: DiagramLayout['sides'] = new Map()
  flows.forEach((flow, index) => {
    const route = diagram.connections[index]?.route
    if (!route?.length) return
    const from = boxes.get(flow.source)!
    const to = boxes.get(flow.target)!
    // Opposite flows share one line, which the canvas then bends apart.
    const hasReverseFlow =
      flow.source !== flow.target &&
      flows.some((other) => other.source === flow.target && other.target === flow.source)
    sides.set(flow.id, hasReverseFlow ? facingSides(from, to) : flowSides(route, from, to))
  })
  return { boxes, sides }
}

let d2Promise: Promise<D2> | undefined

/** D2 is several megabytes, so it is loaded on first use and then kept. */
function loadD2(): Promise<D2> {
  d2Promise ??= import('@d2lang/d2').then(async ({ D2 }) => {
    const d2 = new D2()
    await d2.version() // Fails if the engine could not start, so that the next layout tries again.
    return d2
  })
  d2Promise.catch(() => {
    d2Promise = undefined
  })
  return d2Promise
}

export async function computeLayout(
  id: AutoLayoutId,
  nodes: DiagramNode[],
  edges: DiagramEdge[]
): Promise<DiagramLayout> {
  if (id === 'fcose') return computeOrganicLayout(nodes, edges)

  const { engine, direction } = D2_LAYOUTS[id]
  const input = buildLayoutSource(nodes, edges, direction)
  const d2 = await loadD2()
  return readLayout(await d2.compile(input.source, { layout: engine }), input)
}

/** Move the nodes to their new places. Only containers change size. */
export function applyLayoutToNodes(nodes: DiagramNode[], { boxes }: DiagramLayout): DiagramNode[] {
  const containerIds = new Set(nodes.map((node) => node.parentId))
  return nodes.map((node) => {
    const box = boxes.get(node.id)
    if (!box) return node
    const parentBox = node.parentId ? boxes.get(node.parentId) : undefined
    const position = { x: box.x - (parentBox?.x ?? 0), y: box.y - (parentBox?.y ?? 0) }
    if (!containerIds.has(node.id)) return { ...node, position }

    const size = { width: box.width, height: box.height }
    return {
      ...node,
      position,
      style: { ...node.style, ...size },
      measured: size,
      // Set once a user has resized the node, and then wins over `style`.
      ...(node.width !== undefined && { width: size.width }),
      ...(node.height !== undefined && { height: size.height }),
    }
  })
}

/** Attach each flow to the sides chosen for it. */
export function applyLayoutToEdges(
  edges: DiagramEdge[],
  nodes: DiagramNode[],
  { sides }: DiagramLayout
): DiagramEdge[] {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  return edges.map((edge) => {
    const side = sides.get(edge.id)
    if (!side) return edge
    return {
      ...edge,
      ...(hasNamedHandles(nodesById.get(edge.source)) && { sourceHandle: `${side.source}-source` }),
      ...(hasNamedHandles(nodesById.get(edge.target)) && { targetHandle: `${side.target}-target` }),
    }
  })
}
