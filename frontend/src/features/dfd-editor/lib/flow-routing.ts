/**
 * Orthogonal routing for imported flows (#682, follow-up to #828).
 *
 * The importer can only pick the side a flow leaves and enters by, so a flow
 * whose ends have an element or an unrelated zone directly between them is
 * still drawn straight through it. This works out a path that goes around the
 * boxes in the way instead: candidate lines run along the edges of every box
 * plus a margin, and a shortest path over those lines, with a cost per bend,
 * gives the route.
 *
 * Pure geometry, no React and no React Flow, so the importer's tests and the
 * edge component can measure exactly the same path.
 */

export interface RoutePoint {
  x: number
  y: number
}

/** A box on the canvas, in absolute coordinates. */
export interface RouteRect {
  x: number
  y: number
  width: number
  height: number
}

export type RouteSide = 'left' | 'right' | 'top' | 'bottom'

/** How far a route keeps from a box it goes around. */
const DEFAULT_MARGIN = 12
/** How much a bend costs, in pixels of length, so a route prefers few corners. */
const BEND_COST = 30
/** Length multiplier for a segment that leaves the area the diagram occupies. */
const OUTSIDE_COST = 4
/** Segments shorter than this are not treated as crossing a box. */
const EPS = 0.5

const OUTWARD: Record<RouteSide, RoutePoint> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
}

function inflate(rect: RouteRect, margin: number): RouteRect {
  return { x: rect.x - margin, y: rect.y - margin, width: rect.width + 2 * margin, height: rect.height + 2 * margin }
}

function strictlyInside(point: RoutePoint, rect: RouteRect): boolean {
  return (
    point.x > rect.x + EPS &&
    point.x < rect.x + rect.width - EPS &&
    point.y > rect.y + EPS &&
    point.y < rect.y + rect.height - EPS
  )
}

/** True when the axis-aligned segment from ``a`` to ``b`` runs through ``rect``. */
function crossesRect(a: RoutePoint, b: RoutePoint, rect: RouteRect): boolean {
  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)
  return (
    minX < rect.x + rect.width - EPS &&
    maxX > rect.x + EPS &&
    minY < rect.y + rect.height - EPS &&
    maxY > rect.y + EPS
  )
}

function crossesAny(a: RoutePoint, b: RoutePoint, rects: RouteRect[]): boolean {
  return rects.some((rect) => crossesRect(a, b, rect))
}

function uniqueSorted(values: number[]): number[] {
  const sorted = [...values].sort((left, right) => left - right)
  const result: number[] = []
  for (const value of sorted) {
    if (result.length === 0 || Math.abs(value - result[result.length - 1]) > EPS) result.push(value)
  }
  return result
}

interface QueueItem {
  key: string
  cost: number
  direction: number
}

/** Small binary heap, so the route search does not depend on an extra package. */
class CostQueue {
  private readonly items: QueueItem[] = []

  push(item: QueueItem): void {
    this.items.push(item)
    let index = this.items.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (this.items[parent].cost <= this.items[index].cost) break
      ;[this.items[parent], this.items[index]] = [this.items[index], this.items[parent]]
      index = parent
    }
  }

  pop(): QueueItem | undefined {
    const top = this.items[0]
    const last = this.items.pop()
    if (!top || !last) return top
    if (this.items.length > 0) {
      this.items[0] = last
      let index = 0
      for (;;) {
        const left = 2 * index + 1
        const right = left + 1
        let smallest = index
        if (left < this.items.length && this.items[left].cost < this.items[smallest].cost) smallest = left
        if (right < this.items.length && this.items[right].cost < this.items[smallest].cost) smallest = right
        if (smallest === index) break
        ;[this.items[smallest], this.items[index]] = [this.items[index], this.items[smallest]]
        index = smallest
      }
    }
    return top
  }

  get size(): number {
    return this.items.length
  }
}

/** Drop the points in the middle of a straight run, and any repeated point. */
export function simplifyRoute(points: RoutePoint[]): RoutePoint[] {
  const result: RoutePoint[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (last && Math.abs(last.x - point.x) < EPS && Math.abs(last.y - point.y) < EPS) continue
    if (result.length >= 2) {
      const before = result[result.length - 2]
      const collinear =
        (Math.abs(before.x - last.x) < EPS && Math.abs(last.x - point.x) < EPS) ||
        (Math.abs(before.y - last.y) < EPS && Math.abs(last.y - point.y) < EPS)
      if (collinear) {
        result[result.length - 1] = point
        continue
      }
    }
    result.push(point)
  }
  return result
}

export interface RouteOptions {
  /** How far the route keeps from every box. */
  margin?: number
  /**
   * Boxes the route must not run back through, normally the two boxes it
   * joins. They are left out of the search, but the first and last segments
   * still leave and enter them by design.
   */
  keepClear?: RouteRect[]
}

/** Route a flow from ``start`` to ``end``, going around ``obstacles``. */
export function routeFlow(
  start: RoutePoint,
  startSide: RouteSide,
  end: RoutePoint,
  endSide: RouteSide,
  obstacles: RouteRect[],
  options: RouteOptions = {},
): RoutePoint[] | null {
  const margin = options.margin ?? DEFAULT_MARGIN
  const blocked = [...obstacles, ...(options.keepClear ?? [])].map((obstacle) => inflate(obstacle, margin))
  // Leaving the area the diagram occupies costs more, so a route that can
  // stay inside it does, instead of looping over the top of everything.
  const minX = Math.min(...blocked.map((rect) => rect.x))
  const maxX = Math.max(...blocked.map((rect) => rect.x + rect.width))
  const minY = Math.min(...blocked.map((rect) => rect.y))
  const maxY = Math.max(...blocked.map((rect) => rect.y + rect.height))
  const outside = (a: RoutePoint, b: RoutePoint): number => {
    const x = (a.x + b.x) / 2
    const y = (a.y + b.y) / 2
    return x < minX || x > maxX || y < minY || y > maxY ? OUTSIDE_COST : 1
  }
  const startStub = {
    x: start.x + OUTWARD[startSide].x * margin,
    y: start.y + OUTWARD[startSide].y * margin,
  }
  const endStub = {
    x: end.x + OUTWARD[endSide].x * margin,
    y: end.y + OUTWARD[endSide].y * margin,
  }

  const straight = (): RoutePoint[] | null =>
    (Math.abs(start.x - end.x) < EPS || Math.abs(start.y - end.y) < EPS) && !crossesAny(start, end, blocked)
      ? simplifyRoute([start, end])
      : null

  const direct = straight()
  if (direct) return direct

  const xs = uniqueSorted([
    start.x, end.x, startStub.x, endStub.x,
    ...blocked.flatMap((rect) => [rect.x, rect.x + rect.width]),
  ])
  const ys = uniqueSorted([
    start.y, end.y, startStub.y, endStub.y,
    ...blocked.flatMap((rect) => [rect.y, rect.y + rect.height]),
  ])
  const ring = margin * 2
  const left = xs[0] - ring
  const right = xs[xs.length - 1] + ring
  const top = ys[0] - ring
  const bottom = ys[ys.length - 1] + ring
  const gridX = uniqueSorted([left, ...xs, right])
  const gridY = uniqueSorted([top, ...ys, bottom])

  const pointKey = (x: number, y: number) => `${x}:${y}`
  const usable = new Map<string, RoutePoint>()
  for (const x of gridX) {
    for (const y of gridY) {
      const point = { x, y }
      if (blocked.some((rect) => strictlyInside(point, rect))) continue
      usable.set(pointKey(x, y), point)
    }
  }

  const startKey = pointKey(startStub.x, startStub.y)
  const endKey = pointKey(endStub.x, endStub.y)
  if (!usable.has(startKey) || !usable.has(endKey)) return null

  // Neighbours along each row and column, in the order the grid was built.
  const neighbours = new Map<string, { key: string; point: RoutePoint; direction: number }[]>()
  const connect = (fromKey: string, from: RoutePoint, toKey: string, to: RoutePoint, direction: number) => {
    if (crossesAny(from, to, blocked)) return
    const list = neighbours.get(fromKey) ?? []
    list.push({ key: toKey, point: to, direction })
    neighbours.set(fromKey, list)
  }
  for (let row = 0; row < gridY.length; row += 1) {
    for (let column = 0; column < gridX.length - 1; column += 1) {
      const a = usable.get(pointKey(gridX[column], gridY[row]))
      const b = usable.get(pointKey(gridX[column + 1], gridY[row]))
      if (!a || !b) continue
      connect(pointKey(a.x, a.y), a, pointKey(b.x, b.y), b, 0)
      connect(pointKey(b.x, b.y), b, pointKey(a.x, a.y), a, 0)
    }
  }
  for (let column = 0; column < gridX.length; column += 1) {
    for (let row = 0; row < gridY.length - 1; row += 1) {
      const a = usable.get(pointKey(gridX[column], gridY[row]))
      const b = usable.get(pointKey(gridX[column], gridY[row + 1]))
      if (!a || !b) continue
      connect(pointKey(a.x, a.y), a, pointKey(b.x, b.y), b, 1)
      connect(pointKey(b.x, b.y), b, pointKey(a.x, a.y), a, 1)
    }
  }

  const best = new Map<string, number>()
  const previous = new Map<string, string>()
  const queue = new CostQueue()
  const stateKey = (key: string, direction: number) => `${direction}|${key}`
  const firstDirection = Math.abs(OUTWARD[startSide].x) > 0 ? 0 : 1
  best.set(stateKey(startKey, firstDirection), 0)
  queue.push({ key: stateKey(startKey, firstDirection), cost: 0, direction: firstDirection })
  let goal: string | undefined
  while (queue.size > 0) {
    const current = queue.pop()!
    if (current.cost > (best.get(current.key) ?? Infinity)) continue
    const bar = current.key.indexOf('|')
    const nodeKey = current.key.slice(bar + 1)
    if (nodeKey === endKey) {
      goal = current.key
      break
    }
    const from = usable.get(nodeKey)
    if (!from) continue
    for (const step of neighbours.get(nodeKey) ?? []) {
      const length = Math.abs(step.point.x - from.x) + Math.abs(step.point.y - from.y)
      const cost = current.cost + length * outside(from, step.point) +
        (step.direction === current.direction ? 0 : BEND_COST)
      const key = stateKey(step.key, step.direction)
      if (cost >= (best.get(key) ?? Infinity)) continue
      best.set(key, cost)
      previous.set(key, current.key)
      queue.push({ key, cost, direction: step.direction })
    }
  }
  if (!goal) return null

  const reversed: RoutePoint[] = []
  for (let key: string | undefined = goal; key; key = previous.get(key)) {
    const nodeKey = key.slice(key.indexOf('|') + 1)
    const point = usable.get(nodeKey)
    if (point) reversed.push(point)
  }
  reversed.reverse()
  const points = simplifyRoute([start, ...reversed, end])
  // The first and last segments leave and enter their own boxes by design.
  const drawn = points.every((point, index) =>
    index < 2 || index === points.length - 1 ? true : !crossesAny(points[index - 1], point, blocked),
  )
  return drawn ? points : null
}

/** The point a flow leaves or enters a box by, for the side its handle is on. */
export function sidePoint(rect: RouteRect, side: RouteSide): RoutePoint {
  if (side === 'left') return { x: rect.x, y: rect.y + rect.height / 2 }
  if (side === 'right') return { x: rect.x + rect.width, y: rect.y + rect.height / 2 }
  if (side === 'top') return { x: rect.x + rect.width / 2, y: rect.y }
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height }
}

/** An SVG path for the route, with the corners rounded off. */
export function routePath(points: RoutePoint[], radius = 8): string {
  if (points.length === 0) return ''
  const parts = [`M ${points[0].x} ${points[0].y}`]
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1]
    const corner = points[index]
    const next = points[index + 1]
    const before = Math.min(radius, Math.hypot(corner.x - previous.x, corner.y - previous.y) / 2)
    const after = Math.min(radius, Math.hypot(next.x - corner.x, next.y - corner.y) / 2)
    const entry = {
      x: corner.x - Math.sign(corner.x - previous.x) * before,
      y: corner.y - Math.sign(corner.y - previous.y) * before,
    }
    const exit = {
      x: corner.x + Math.sign(next.x - corner.x) * after,
      y: corner.y + Math.sign(next.y - corner.y) * after,
    }
    parts.push(`L ${entry.x} ${entry.y}`, `Q ${corner.x} ${corner.y} ${exit.x} ${exit.y}`)
  }
  const last = points[points.length - 1]
  parts.push(`L ${last.x} ${last.y}`)
  return parts.join(' ')
}

/** The point half way along the route, for the flow's label. */
export function routeMidpoint(points: RoutePoint[]): RoutePoint {
  if (points.length === 0) return { x: 0, y: 0 }
  const lengths: number[] = []
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const length = Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y)
    lengths.push(length)
    total += length
  }
  let remaining = total / 2
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index]) {
      const ratio = lengths[index] === 0 ? 0 : remaining / lengths[index]
      return {
        x: points[index].x + (points[index + 1].x - points[index].x) * ratio,
        y: points[index].y + (points[index + 1].y - points[index].y) * ratio,
      }
    }
    remaining -= lengths[index]
  }
  return points[points.length - 1]
}
