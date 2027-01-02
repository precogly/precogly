/**
 * Turns the 2D diagram (React Flow nodes and edges) into the shapes of the
 * read-only 3D "terrain" view.
 *
 * The metaphor: trust zones are raised terraces, so a zone with a higher
 * trust level stands taller, and a zone nested in another sits on top of
 * it. Components stand on the terrace of the innermost zone that holds
 * them. Data flows arc through the air from one component to another, so a
 * flow that leaves its zone visibly climbs over the terrace edge.
 *
 * Pure and framework-free, so it can be unit tested and reused by both the
 * guest and the signed-in editor. The 2D canvas's x and y become the 3D x
 * and z; y in 3D is height.
 */
import i18n from '@/i18n'
import type { DiagramEdge, DiagramNode } from '../../types'
import { getZoneColorConfig } from '../../types'
import { canBeEncrypted } from '../../lib/canvas-defaults'
import { getTrustLevel } from '../../lib/zone-trust-level'

/** World units per canvas pixel. */
export const TERRAIN_SCALE = 0.02

/** Height of a zone whose trust level is not set. */
const DEFAULT_ZONE_HEIGHT = 0.6
const MIN_ZONE_HEIGHT = 0.25
const MAX_EXTRA_ZONE_HEIGHT = 1.6
/** System scopes are drawn as a thin slab, not a terrace. */
const SCOPE_HEIGHT = 0.08
const COMPONENT_HEIGHT = 0.9

export type ThreatLevel = 'negligible' | 'low' | 'medium' | 'high' | 'critical'

export const THREAT_LEVEL_ORDER: ThreatLevel[] = ['negligible', 'low', 'medium', 'high', 'critical']

export const THREAT_LEVEL_COLORS: Record<ThreatLevel, string> = {
  negligible: '#94a3b8',
  low: '#3b82f6',
  medium: '#eab308',
  high: '#f97316',
  critical: '#ef4444',
}

export interface ThreatSummary {
  count: number
  /** The worst level among the element's threats. */
  maxLevel: ThreatLevel
}

export type ComponentShape = 'process' | 'datastore' | 'humanActor' | 'systemActor'

export interface TerrainZone {
  id: string
  label: string
  kind: 'trustZone' | 'systemScope'
  /** Id of the zone or scope it is nested in, if any. */
  parentId: string | null
  color: string
  /** Center on the ground plane. */
  x: number
  z: number
  width: number
  depth: number
  /** Height of the slab's bottom (the top of the zone it sits on). */
  base: number
  height: number
  trustLevel: number | null
  threat?: ThreatSummary
}

export interface TerrainComponent {
  id: string
  label: string
  shape: ComponentShape
  x: number
  z: number
  width: number
  depth: number
  /** Height of the ground it stands on. */
  elevation: number
  height: number
  /** Id of the innermost trust zone holding it, if any. */
  zoneId: string | null
  /** Id of the innermost zone or scope holding it, if any. */
  containerId: string | null
  /** It holds other elements, so it is drawn low to keep them visible. */
  hasChildren: boolean
  threat?: ThreatSummary
  /** The technology's icon from the component library, as SVG markup, if it has one. */
  iconSvg: string | null
}

export type Vec3 = [number, number, number]

export interface TerrainFlow {
  id: string
  label: string
  sourceId: string
  targetId: string
  start: Vec3
  /** Control point of the quadratic arc. */
  control: Vec3
  end: Vec3
  /** Highest point the arc reaches, for placing its label. */
  apex: Vec3
  /** The source and target stand in different trust zones. */
  crossesBoundary: boolean
  encrypted: boolean
  /** False for energy, signals and the like, which nobody can encrypt. */
  canBeEncrypted: boolean
  threat?: ThreatSummary
}

/** Data that leaves its zone unencrypted: drawn red and dashed. */
export function isUnencryptedCrossing(flow: TerrainFlow): boolean {
  return flow.crossesBoundary && flow.canBeEncrypted && !flow.encrypted
}

export interface TerrainLayout {
  zones: TerrainZone[]
  components: TerrainComponent[]
  flows: TerrainFlow[]
  /** Center and radius of everything, for placing the camera. */
  center: Vec3
  radius: number
}

const COMPONENT_SHAPES = new Set<string>(['process', 'datastore', 'humanActor', 'systemActor'])

function sizeOf(node: DiagramNode): { width: number; height: number } {
  const styleWidth = typeof node.style?.width === 'number' ? node.style.width : undefined
  const styleHeight = typeof node.style?.height === 'number' ? node.style.height : undefined
  return {
    width: node.measured?.width ?? node.width ?? styleWidth ?? 120,
    height: node.measured?.height ?? node.height ?? styleHeight ?? 80,
  }
}

/** Absolute canvas positions: React Flow stores a child's position relative to its parent. */
function absolutePositions(nodes: DiagramNode[]): Map<string, { x: number; y: number }> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const resolved = new Map<string, { x: number; y: number }>()

  const resolve = (node: DiagramNode, seen: Set<string>): { x: number; y: number } => {
    const cached = resolved.get(node.id)
    if (cached) return cached
    let position = { x: node.position.x, y: node.position.y }
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    if (parent && !seen.has(parent.id)) {
      seen.add(node.id)
      const parentPosition = resolve(parent, seen)
      position = { x: position.x + parentPosition.x, y: position.y + parentPosition.y }
    }
    resolved.set(node.id, position)
    return position
  }

  nodes.forEach((node) => resolve(node, new Set()))
  return resolved
}

function zoneHeight(node: DiagramNode): number {
  if (node.type === 'systemScope') return SCOPE_HEIGHT
  const level = getTrustLevel(node.data)
  if (level === null) return DEFAULT_ZONE_HEIGHT
  return MIN_ZONE_HEIGHT + (level / 100) * MAX_EXTRA_ZONE_HEIGHT
}

/** Order zones so a parent always comes before the zones nested in it. */
function zoneDepth(node: DiagramNode, byId: Map<string, DiagramNode>): number {
  let depth = 0
  let current = node.parentId ? byId.get(node.parentId) : undefined
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    depth++
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return depth
}

/** The nearest ancestor that is a zone or scope, walking up parentId. */
function nearestContainer(
  node: DiagramNode,
  byId: Map<string, DiagramNode>,
  types: Set<string>
): DiagramNode | undefined {
  let current = node.parentId ? byId.get(node.parentId) : undefined
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (current.type && types.has(current.type)) return current
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return undefined
}

/** The technology value the 2D node draws its icon from. */
function technologyOf(node: DiagramNode): string | undefined {
  const { technology, componentRef } = node.data as { technology?: unknown; componentRef?: unknown }
  if (typeof technology === 'string' && technology) return technology
  return typeof componentRef === 'string' && componentRef ? componentRef : undefined
}

const CONTAINER_TYPES = new Set(['trustZone', 'systemScope'])
const TRUST_ZONE_TYPES = new Set(['trustZone'])

export function buildTerrainLayout(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  threatSummaries: Map<string, ThreatSummary> = new Map(),
  /** Icon for a technology value; the 2D nodes read `technology`, then `componentRef`. */
  iconFor: (technology: string | undefined) => string | null = () => null
): TerrainLayout {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const positions = absolutePositions(nodes)

  // Zones and scopes, parents first, so each knows the top of what it stands on.
  const containerNodes = nodes
    .filter((node) => node.type && CONTAINER_TYPES.has(node.type))
    .sort((a, b) => zoneDepth(a, byId) - zoneDepth(b, byId))

  const containerTop = new Map<string, number>()
  const zones: TerrainZone[] = containerNodes.map((node) => {
    const position = positions.get(node.id)!
    const size = sizeOf(node)
    const parent = nearestContainer(node, byId, CONTAINER_TYPES)
    const base = parent ? (containerTop.get(parent.id) ?? 0) : 0
    const height = zoneHeight(node)
    containerTop.set(node.id, base + height)
    const isScope = node.type === 'systemScope'
    return {
      id: node.id,
      label: node.data.label || (isScope ? i18n.t('dfd-editor:terrainLayout.system') : i18n.t('dfd-editor:terrainLayout.trustZone')),
      kind: isScope ? 'systemScope' : 'trustZone',
      parentId: parent?.id ?? null,
      color: isScope ? '#64748b' : getZoneColorConfig(node.data.zoneColor as string | undefined).borderColor,
      x: (position.x + size.width / 2) * TERRAIN_SCALE,
      z: (position.y + size.height / 2) * TERRAIN_SCALE,
      width: size.width * TERRAIN_SCALE,
      depth: size.height * TERRAIN_SCALE,
      base,
      height,
      trustLevel: isScope ? null : getTrustLevel(node.data),
      threat: threatSummaries.get(node.id),
    }
  })

  const components: TerrainComponent[] = nodes
    .filter((node) => node.type && COMPONENT_SHAPES.has(node.type))
    .map((node) => {
      const position = positions.get(node.id)!
      const size = sizeOf(node)
      const container = nearestContainer(node, byId, CONTAINER_TYPES)
      const zone = nearestContainer(node, byId, TRUST_ZONE_TYPES)
      // A process that holds children is drawn lower so its children stay visible.
      const hasChildren = nodes.some((other) => other.parentId === node.id)
      return {
        id: node.id,
        label: node.data.label || node.type || i18n.t('common:component'),
        shape: node.type as ComponentShape,
        x: (position.x + size.width / 2) * TERRAIN_SCALE,
        z: (position.y + size.height / 2) * TERRAIN_SCALE,
        width: Math.max(size.width * TERRAIN_SCALE, 0.6),
        depth: Math.max(size.height * TERRAIN_SCALE, 0.6),
        elevation: container ? (containerTop.get(container.id) ?? 0) : 0,
        height: hasChildren ? 0.15 : COMPONENT_HEIGHT,
        zoneId: zone?.id ?? null,
        containerId: container?.id ?? null,
        hasChildren,
        threat: threatSummaries.get(node.id),
        iconSvg: iconFor(technologyOf(node)),
      }
    })

  const componentById = new Map(components.map((component) => [component.id, component]))

  // Flows between the same two components fan out so they do not overlap.
  const pairCount = new Map<string, number>()
  const flows: TerrainFlow[] = []
  for (const edge of edges) {
    if (edge.type === 'trustBoundary') continue
    const source = componentById.get(edge.source)
    const target = componentById.get(edge.target)
    if (!source || !target) continue

    const pairKey = [edge.source, edge.target].sort().join('|')
    const index = pairCount.get(pairKey) ?? 0
    pairCount.set(pairKey, index + 1)

    const start: Vec3 = [source.x, source.elevation + source.height, source.z]
    const end: Vec3 = [target.x, target.elevation + target.height, target.z]
    const dx = end[0] - start[0]
    const dz = end[2] - start[2]
    const distance = Math.hypot(dx, dz)
    const lift = 1.2 + distance * 0.35 + index * 0.7
    // Sideways nudge for parallel flows, perpendicular to the flow on the ground.
    const sideways = distance > 0 ? (index % 2 === 0 ? 1 : -1) * Math.ceil(index / 2) * 0.6 : 0
    const nx = distance > 0 ? -dz / distance : 0
    const nz = distance > 0 ? dx / distance : 0
    const control: Vec3 = [
      (start[0] + end[0]) / 2 + nx * sideways,
      Math.max(start[1], end[1]) + lift,
      (start[2] + end[2]) / 2 + nz * sideways,
    ]
    // The quadratic Bezier at t = 0.5.
    const apex: Vec3 = [
      0.25 * start[0] + 0.5 * control[0] + 0.25 * end[0],
      0.25 * start[1] + 0.5 * control[1] + 0.25 * end[1],
      0.25 * start[2] + 0.5 * control[2] + 0.25 * end[2],
    ]

    const data = edge.data ?? {}
    flows.push({
      id: edge.id,
      label: typeof data.label === 'string' ? data.label : '',
      sourceId: edge.source,
      targetId: edge.target,
      start,
      control,
      end,
      apex,
      crossesBoundary: source.zoneId !== target.zoneId,
      encrypted: data.encrypted === true,
      canBeEncrypted: canBeEncrypted(data),
      threat: threatSummaries.get(edge.id),
    })
  }

  // Bounds over zones and components, for the camera.
  const points: Array<[number, number]> = [
    ...zones.flatMap((zone): Array<[number, number]> => [
      [zone.x - zone.width / 2, zone.z - zone.depth / 2],
      [zone.x + zone.width / 2, zone.z + zone.depth / 2],
    ]),
    ...components.map((component): [number, number] => [component.x, component.z]),
  ]
  if (points.length === 0) {
    return { zones, components, flows, center: [0, 0, 0], radius: 10 }
  }
  const xs = points.map((point) => point[0])
  const zs = points.map((point) => point[1])
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  return {
    zones,
    components,
    flows,
    center: [(minX + maxX) / 2, 0, (minZ + maxZ) / 2],
    radius: Math.max(Math.hypot(maxX - minX, maxZ - minZ) / 2, 4),
  }
}

/** Count and worst level of the threats on each element. */
export function summarizeThreats(
  threats: Array<{ level: string; targets: Array<{ id: string }> }>
): Map<string, ThreatSummary> {
  const summaries = new Map<string, ThreatSummary>()
  for (const threat of threats) {
    const level = (THREAT_LEVEL_ORDER as string[]).includes(threat.level)
      ? (threat.level as ThreatLevel)
      : 'negligible'
    for (const target of threat.targets) {
      const current = summaries.get(target.id)
      if (!current) {
        summaries.set(target.id, { count: 1, maxLevel: level })
      } else {
        current.count++
        if (THREAT_LEVEL_ORDER.indexOf(level) > THREAT_LEVEL_ORDER.indexOf(current.maxLevel)) {
          current.maxLevel = level
        }
      }
    }
  }
  return summaries
}
