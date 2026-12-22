/**
 * Turns the 3D layout into the castle view's plan of a medieval town.
 *
 * Trust zones are walled castles on flat ground, and a higher trust level
 * gives a higher wall. Data flows are roads: a road that enters or leaves a
 * zone passes through a gate in its wall. A road that only has to get past a
 * zone it has nothing to do with bends around it, or goes under it through a
 * tunnel, so a gate always means "this flow crosses this boundary".
 *
 * No rendering here, so it can be unit tested.
 */
import { CatmullRomCurve3, Vector3 } from 'three'
import type { TerrainComponent, TerrainFlow, TerrainLayout, TerrainZone, Vec3 } from '../terrain-layout'

/** Each nested zone's floor lies a little higher, so floors never flicker into each other. */
const FLOOR_STEP = 0.03
const GATE_WIDTH = 1.5
/** How far a road runs straight before and after a gate. */
const GATE_APPROACH = 0.6

export type Side = 'n' | 's' | 'e' | 'w'
type Point = [number, number]

export interface CastleGate {
  flowId: string
  side: Side
  /** Position along the side, measured from the zone's center. */
  at: number
  /** Narrower than 1 when many gates share one wall. */
  scale: number
  /** The road only passes under this zone; it does not enter it. */
  tunnel: boolean
}

export interface CastleZone {
  zone: TerrainZone
  floor: number
  wallHeight: number
  towerRadius: number
  gates: CastleGate[]
}

export interface CastleComponent {
  component: TerrainComponent
  floor: number
}

export interface CastleRoad {
  flow: TerrainFlow
  /** Evenly spaced points along the road, from source to target. */
  points: Vec3[]
  /** Whether the road is underground at each point. */
  hidden: boolean[]
  /** Index of the point that carries the label and any fire. */
  middle: number
}

export interface CastleLayout {
  zones: CastleZone[]
  components: CastleComponent[]
  roads: CastleRoad[]
  center: Vec3
  radius: number
}

export function wallHeight(zone: TerrainZone): number {
  if (zone.kind === 'systemScope') return 0.3
  return zone.trustLevel === null ? 0.75 : 0.5 + (zone.trustLevel / 100) * 0.8
}

function contains(zone: TerrainZone, [x, z]: Point): boolean {
  return Math.abs(x - zone.x) < zone.width / 2 && Math.abs(z - zone.z) < zone.depth / 2
}

/** Ids of the zones and scopes around something, innermost first. */
function enclosing(containerId: string | null, byId: Map<string, TerrainZone>): string[] {
  const ids: string[] = []
  let current = containerId ? byId.get(containerId) : undefined
  while (current && !ids.includes(current.id)) {
    ids.push(current.id)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return ids
}

interface Crossing {
  zone: TerrainZone
  /** Position along the path, 0 to 1. */
  t: number
  entering: boolean
  side: Side
  at: number
}

const PATH_STEPS = 64

/** A point on the curve from a to b that bends sideways by `bend`. */
function pathPoint(a: Point, b: Point, bend: number, t: number): Point {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz) || 1
  const sideways = 4 * t * (1 - t) * bend
  return [a[0] + dx * t - (dz / length) * sideways, a[1] + dz * t + (dx / length) * sideways]
}

function crossingsOf(zone: TerrainZone, path: (t: number) => Point): Crossing[] {
  const found: Crossing[] = []
  let inside = contains(zone, path(0))
  for (let step = 1; step <= PATH_STEPS; step++) {
    const next = contains(zone, path(step / PATH_STEPS))
    if (next === inside) continue
    // Close in on the wall between the last two steps.
    let low = (step - 1) / PATH_STEPS
    let high = step / PATH_STEPS
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2
      if (contains(zone, path(mid)) === inside) low = mid
      else high = mid
    }
    const [x, z] = path(high)
    const distances: Array<[Side, number]> = [
      ['e', Math.abs(x - (zone.x + zone.width / 2))],
      ['w', Math.abs(x - (zone.x - zone.width / 2))],
      ['s', Math.abs(z - (zone.z + zone.depth / 2))],
      ['n', Math.abs(z - (zone.z - zone.depth / 2))],
    ]
    const side = distances.sort((a, b) => a[1] - b[1])[0][0]
    found.push({ zone, t: high, entering: next, side, at: side === 'n' || side === 's' ? x - zone.x : z - zone.z })
    inside = next
  }
  return found
}

const BENDS = [0, 0.7, -0.7, 1.5, -1.5, 2.6, -2.6, 4, -4, 6, -6]

interface Route {
  start: Point
  end: Point
  bend: number
  crossings: Crossing[]
}

/** Picks the least troublesome of a few bends: straight if possible, around buildings and unrelated zones if not. */
function chooseRoute(
  flow: TerrainFlow,
  layout: TerrainLayout,
  byId: Map<string, TerrainZone>,
  components: Map<string, TerrainComponent>,
  nudge: number
): Route {
  const source = components.get(flow.sourceId)!
  const target = components.get(flow.targetId)!
  const start: Point = [source.x, source.z]
  const end: Point = [target.x, target.z]
  const around = [enclosing(source.containerId, byId), enclosing(target.containerId, byId)]
  // The zones this flow really enters or leaves.
  const expected = new Set([
    ...around[0].filter((id) => !around[1].includes(id)),
    ...around[1].filter((id) => !around[0].includes(id)),
  ])
  const obstacles = layout.components.filter(
    (other) => other !== source && other !== target && !other.hasChildren
  )

  let best: { route: Route; cost: number } | null = null
  for (const candidate of BENDS) {
    const bend = candidate + nudge
    const path = (t: number) => pathPoint(start, end, bend, t)
    const crossings = layout.zones.flatMap((zone) => crossingsOf(zone, path)).sort((a, b) => a.t - b.t)

    let cost = Math.abs(candidate) * 0.6
    for (const other of obstacles) {
      const reach = Math.max(other.width, other.depth) / 2 + 0.35
      for (let step = 1; step < 24; step++) {
        const [x, z] = path(step / 24)
        if (Math.hypot(x - other.x, z - other.z) < reach) {
          cost += 5
          break
        }
      }
    }
    for (const zone of layout.zones) {
      if (zone.kind === 'systemScope') continue
      const times = crossings.filter((crossing) => crossing.zone === zone).length
      cost += expected.has(zone.id) ? Math.max(0, times - 1) * 6 : times * 5
    }
    if (!best || cost < best.cost) best = { route: { start, end, bend, crossings }, cost }
  }
  return best!.route
}

/** Moves gates that share a wall apart, and away from the corner towers. */
function spreadGates(gates: CastleGate[], sideLength: number, towerRadius: number) {
  const room = Math.max(sideLength - towerRadius * 2.6, 0.4)
  const spacing = Math.min(GATE_WIDTH, room / gates.length)
  const sorted = [...gates].sort((a, b) => a.at - b.at)
  const limit = room / 2 - spacing / 2
  sorted.forEach((gate, index) => {
    gate.scale = spacing / GATE_WIDTH
    gate.at = Math.max(gate.at, index === 0 ? -limit : sorted[index - 1].at + spacing)
  })
  for (let index = sorted.length - 1; index >= 0; index--) {
    const gate = sorted[index]
    gate.at = Math.min(gate.at, index === sorted.length - 1 ? limit : sorted[index + 1].at - spacing)
  }
}

const NORMALS: Record<Side, Point> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }

/** Where a gate stands on the ground plane. */
export function gatePosition(zone: TerrainZone, side: Side, at: number): Point {
  const [nx, nz] = NORMALS[side]
  return nx === 0 ? [zone.x + at, zone.z + (nz * zone.depth) / 2] : [zone.x + (nx * zone.width) / 2, zone.z + at]
}

export function buildCastleLayout(layout: TerrainLayout): CastleLayout {
  const byId = new Map(layout.zones.map((zone) => [zone.id, zone]))
  const components = new Map(layout.components.map((component) => [component.id, component]))

  const zones: CastleZone[] = layout.zones.map((zone) => ({
    zone,
    floor: enclosing(zone.id, byId).length * FLOOR_STEP,
    wallHeight: wallHeight(zone),
    towerRadius: Math.min(0.5, Math.min(zone.width, zone.depth) * 0.1),
    gates: [],
  }))
  const castleById = new Map(zones.map((castle) => [castle.zone.id, castle]))
  const floorAt = (point: Point) =>
    zones.reduce((floor, castle) => (contains(castle.zone, point) ? Math.max(floor, castle.floor) : floor), 0)

  // First every route and its gates, then the final roads: gates that share a
  // wall push each other aside, and the roads have to follow.
  const pairs = new Map<string, number>()
  const planned = layout.flows.map((flow) => {
    const pair = [flow.sourceId, flow.targetId].sort()
    const index = pairs.get(pair.join('|')) ?? 0
    pairs.set(pair.join('|'), index + 1)
    // Flows between the same two components fan out; the sign keeps both directions apart.
    const direction = flow.sourceId === pair[0] ? 1 : -1
    const nudge = index === 0 ? 0 : (index % 2 === 1 ? 1 : -1) * Math.ceil(index / 2) * 1.1 * direction
    const route = chooseRoute(flow, layout, byId, components, nudge)
    const ends = [flow.sourceId, flow.targetId].map((id) => enclosing(components.get(id)!.containerId, byId))
    const related = new Set([...ends[0], ...ends[1]])
    const gates = route.crossings.map((crossing) => {
      const gate: CastleGate = {
        flowId: flow.id,
        side: crossing.side,
        at: crossing.at,
        scale: 1,
        tunnel: !related.has(crossing.zone.id) && crossing.zone.kind === 'trustZone',
      }
      castleById.get(crossing.zone.id)!.gates.push(gate)
      return gate
    })
    return { flow, route, gates, related }
  })

  for (const castle of zones) {
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const gates = castle.gates.filter((gate) => gate.side === side)
      const length = side === 'n' || side === 's' ? castle.zone.width : castle.zone.depth
      if (gates.length > 0) spreadGates(gates, length, castle.towerRadius)
    }
  }

  const roads = planned.map(({ flow, route, gates, related }): CastleRoad => {
    const { start, end, bend, crossings } = route
    const places = crossings.map((crossing, index) => gatePosition(crossing.zone, gates[index].side, gates[index].at))
    const anchors: Point[] = [start]
    let previous = 0
    const bendUpTo = (t: number) => {
      if (bend !== 0 && t - previous > 0.25) anchors.push(pathPoint(start, end, bend, (previous + t) / 2))
      previous = t
    }
    crossings.forEach((crossing, index) => {
      bendUpTo(crossing.t)
      const [x, z] = places[index]
      const neighbors = [index > 0 ? places[index - 1] : start, index < places.length - 1 ? places[index + 1] : end]
      const gap = Math.min(...neighbors.map((other) => Math.hypot(other[0] - x, other[1] - z)))
      const reach = Math.min(GATE_APPROACH, gap / 2.5) * (crossing.entering ? 1 : -1)
      const [nx, nz] = NORMALS[crossing.side]
      anchors.push([x + nx * reach, z + nz * reach], [x - nx * reach, z - nz * reach])
    })
    bendUpTo(1)
    anchors.push(end)

    const curve = new CatmullRomCurve3(anchors.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
    const count = Math.min(240, Math.max(12, Math.ceil(curve.getLength() * 6)))
    const flat = curve.getSpacedPoints(count).map((point): Point => [point.x, point.z])
    const under = layout.zones.filter((zone) => zone.kind === 'trustZone' && !related.has(zone.id))
    const hidden = flat.map((point) => under.some((zone) => contains(zone, point)))
    return {
      flow,
      points: flat.map((point): Vec3 => [point[0], floorAt(point), point[1]]),
      hidden,
      middle: visibleMiddle(flat, hidden, zones),
    }
  })

  return {
    zones,
    components: layout.components.map((component) => ({
      component,
      floor: component.containerId ? (castleById.get(component.containerId)?.floor ?? 0) : 0,
    })),
    roads,
    center: layout.center,
    radius: layout.radius,
  }
}

/** The point nearest the road's middle that is above ground and not in a gate. */
function visibleMiddle(points: Point[], hidden: boolean[], zones: CastleZone[]): number {
  const half = (points.length - 1) / 2
  const nearWall = ([x, z]: Point) =>
    zones.some(({ zone }) => {
      const dx = Math.abs(x - zone.x) - zone.width / 2
      const dz = Math.abs(z - zone.z) - zone.depth / 2
      return Math.max(dx, dz) < 0.8 && Math.max(dx, dz) > -0.8
    })
  let best = Math.round(half)
  let bestCost = Infinity
  points.forEach((point, index) => {
    if (hidden[index]) return
    const cost = Math.abs(index - half) + (nearWall(point) ? points.length * 0.3 : 0)
    if (cost < bestCost) {
      best = index
      bestCost = cost
    }
  })
  return best
}
