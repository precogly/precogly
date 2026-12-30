import { describe, expect, it } from 'vitest'
import { routeFlow, routeMidpoint, routePath, simplifyRoute, type RoutePoint, type RouteRect } from '../lib/flow-routing'

const BOX: RouteRect = { x: 100, y: 0, width: 100, height: 100 }

function crosses(a: RoutePoint, b: RoutePoint, rect: RouteRect): boolean {
  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)
  return minX < rect.x + rect.width && maxX > rect.x && minY < rect.y + rect.height && maxY > rect.y
}

function crossesAny(points: RoutePoint[], rects: RouteRect[]): boolean {
  return rects.some((rect) => points.some((point, index) => index > 0 && crosses(points[index - 1], point, rect)))
}

describe('routeFlow', () => {
  it('draws a straight line when nothing is in the way', () => {
    const route = routeFlow({ x: 0, y: 50 }, 'right', { x: 60, y: 50 }, 'left', [])
    expect(route).toEqual([{ x: 0, y: 50 }, { x: 60, y: 50 }])
  })

  it('goes around a box that sits between two facing handles', () => {
    const route = routeFlow({ x: 0, y: 50 }, 'right', { x: 300, y: 50 }, 'left', [BOX])!
    expect(route.length).toBeGreaterThan(2)
    expect(crossesAny(route, [BOX])).toBe(false)
    // It leaves and enters on the side it was given.
    expect(route[0]).toEqual({ x: 0, y: 50 })
    expect(route[route.length - 1]).toEqual({ x: 300, y: 50 })
    expect(route[1].y).toBe(50)
    expect(route[route.length - 2].y).toBe(50)
  })

  it('keeps the margin from every box it passes', () => {
    const route = routeFlow({ x: 0, y: 50 }, 'right', { x: 300, y: 50 }, 'left', [BOX], { margin: 20 })!
    const clearance = Math.min(
      ...route.slice(1, -1).map((point) => Math.min(
        Math.abs(point.y - BOX.y),
        Math.abs(point.y - (BOX.y + BOX.height)),
      )),
    )
    expect(clearance).toBeGreaterThanOrEqual(20)
  })

  it('does not run back through the boxes it joins', () => {
    // The source's own box is where the route starts, so it must not come
    // back through it on the way to the target.
    const source: RouteRect = { x: 0, y: 0, width: 100, height: 100 }
    const target: RouteRect = { x: 300, y: 0, width: 100, height: 100 }
    const between: RouteRect = { x: 140, y: 0, width: 80, height: 100 }
    const route = routeFlow({ x: 100, y: 50 }, 'right', { x: 300, y: 50 }, 'left', [between], { keepClear: [source, target] })!
    expect(crossesAny(route.slice(1, -1), [source, target])).toBe(false)
  })

  it('returns null when every way round is walled off', () => {
    const walls: RouteRect[] = [
      { x: 60, y: -40, width: 40, height: 140 },
      { x: 0, y: -40, width: 200, height: 40 },
      { x: 0, y: 60, width: 200, height: 40 },
    ]
    expect(routeFlow({ x: 0, y: 10 }, 'right', { x: 100, y: 10 }, 'left', walls)).toBeNull()
  })
})

describe('simplifyRoute', () => {
  it('drops repeated points and the points in the middle of a straight run', () => {
    expect(simplifyRoute([
      { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 },
    ])).toEqual([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }])
  })
})

describe('routePath', () => {
  it('draws each corner as a short quadratic curve', () => {
    const path = routePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])
    expect(path.startsWith('M 0 0')).toBe(true)
    expect(path.match(/Q/g)).toHaveLength(1)
    expect(path.endsWith('L 100 100')).toBe(true)
  })
})

describe('routeMidpoint', () => {
  it('lands half way along the route, not half way between its ends', () => {
    // 100 across then 100 down: half way is the corner.
    expect(routeMidpoint([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])).toEqual({ x: 100, y: 0 })
  })
})
