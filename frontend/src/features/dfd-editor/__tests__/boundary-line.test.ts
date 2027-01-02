import { describe, expect, it } from 'vitest'
import { boundaryLine, type BoundaryBox } from '../lib/boundary-line'

/** A zone at the grid the importer uses: 180x80 nodes, 40 gaps, 60 padding. */
function zone(x: number, y: number, width = 360, height = 260): BoundaryBox {
  return { x, y, width, height }
}

describe('boundaryLine', () => {
  it('draws a vertical fence in the gap between zones that sit side by side', () => {
    const line = boundaryLine(zone(0, 0), zone(400, 0))
    expect(line).not.toBeNull()
    // Gap runs from 360 to 400, so the fence sits at 380.
    expect(line!.x1).toBe(380)
    expect(line!.x2).toBe(380)
    expect(line!.y1).toBe(0)
    expect(line!.y2).toBe(260)
  })

  it('stops at the part where the two zones face each other', () => {
    // The second zone starts 100px lower, so only 160px of the two heights
    // face each other. The old rule ran 120px past both connection points.
    const line = boundaryLine(zone(0, 0), zone(400, 100))!
    expect(line.y1).toBe(100)
    expect(line.y2).toBe(260)
    expect(line.labelY).toBe(180)
  })

  it('draws a horizontal fence between zones that are stacked', () => {
    const line = boundaryLine(zone(0, 0), zone(0, 300))!
    expect(line.y1).toBe(280)
    expect(line.y2).toBe(280)
    expect(line.x1).toBe(0)
    expect(line.x2).toBe(360)
  })

  it('keeps the fence short when the zones sit diagonally', () => {
    // Mobile top left, Cloud down and to the right: the gap is wider
    // vertically, so the fence is horizontal and only as long as one zone.
    const line = boundaryLine(zone(0, 0), zone(400, 400))!
    expect(line.y1).toBe(330)
    expect(line.y2).toBe(330)
    expect(line.x2 - line.x1).toBeLessThanOrEqual(120)
    // Centred between the two zones rather than reaching across the diagram.
    expect((line.x1 + line.x2) / 2).toBe(380)
  })

  it('keeps the fence out of a zone that sits between the two (issue #684, bug 1)', () => {
    // The bike model as it imports: Mobile, then Bike Fleet, then Cloud in a
    // row. A boundary recorded between Mobile and Cloud used to be drawn at
    // x=580, straight through Bike Fleet.
    const mobile = zone(0, 0)
    const bikeFleet = zone(400, 0)
    const cloud = zone(800, 0)
    const line = boundaryLine(mobile, cloud, [bikeFleet])!
    expect(line.x1).toBeGreaterThan(mobile.x + mobile.width)
    expect(line.x1).toBeLessThan(bikeFleet.x)
  })

  it('hugs the far zone when the near side is blocked too', () => {
    const mobile = zone(0, 0)
    const bikeFleet = zone(400, 0)
    const cloud = zone(800, 0)
    // A narrow zone right beside Mobile's facing edge takes the near side.
    const narrow = zone(365, 0, 30, 260)
    const line = boundaryLine(mobile, cloud, [bikeFleet, narrow])!
    expect(line.x1).toBeGreaterThan(bikeFleet.x + bikeFleet.width)
    expect(line.x1).toBeLessThan(cloud.x)
  })

  it('has no fence to draw when one zone contains the other', () => {
    expect(boundaryLine(zone(0, 0, 800, 600), zone(100, 100))).toBeNull()
  })

  it('stays inside a gap narrower than the hugging offset', () => {
    // A 9px gap between the two zones: hugging either side by 10px would put
    // the fence inside a zone, so the offset is clamped to half the gap.
    const line = boundaryLine(zone(0, 0, 100, 200), zone(109, 0, 200, 200))!
    expect(line.x1).toBeGreaterThan(100)
    expect(line.x1).toBeLessThan(109)
  })

  it('looks across the gap when the middle and both edges are taken', () => {
    const mobile = zone(0, 0)
    const cloud = zone(800, 0)
    // One zone takes the middle of the gap, two more sit beside the facing
    // edges, and a quarter of the way across is clear.
    const middle = zone(520, 0, 120, 260)
    const nearEdge = zone(365, 0, 30, 260)
    const farEdge = zone(770, 0, 30, 260)
    const line = boundaryLine(mobile, cloud, [middle, nearEdge, farEdge])!
    expect(line.x1).toBe(470)
    for (const blocker of [middle, nearEdge, farEdge]) {
      expect(line.x1 < blocker.x || line.x1 > blocker.x + blocker.width).toBe(true)
    }
  })

  it('falls back to the middle when every position in the gap is blocked', () => {
    const mobile = zone(0, 0)
    const cloud = zone(800, 0)
    // A single zone filling the whole gap leaves nowhere clear to draw.
    const wide = zone(361, 0, 438, 260)
    const line = boundaryLine(mobile, cloud, [wide])!
    expect(line.x1).toBe(580)
  })

  it('scans for the nearest clear column when every candidate is blocked', () => {
    const mobile = zone(0, 0)
    const cloud = zone(800, 0)
    // Two zones cover the middle, both hugging positions and both quarters,
    // and leave one clear column between them. The fence goes there instead of
    // back to the middle, where it would cut through the first zone.
    const nearMiddle = zone(361, 0, 240, 260)
    const farMiddle = zone(650, 0, 150, 260)
    const line = boundaryLine(mobile, cloud, [nearMiddle, farMiddle])!
    expect(line.x1).toBeGreaterThan(nearMiddle.x + nearMiddle.width)
    expect(line.x1).toBeLessThan(farMiddle.x)
  })

  it('scans for a clear row when a stacked gap has every candidate blocked', () => {
    const top = zone(0, 0)
    const bottom = zone(0, 400)
    // Same shape on the horizontal branch: the middle, both hugging rows and
    // both quarters are taken, and a clear row sits above the first zone.
    const nearMiddle = zone(0, 262, 360, 40)
    const farMiddle = zone(0, 320, 360, 50)
    const nearBottom = zone(0, 380, 360, 20)
    const line = boundaryLine(top, bottom, [nearMiddle, farMiddle, nearBottom])!
    expect(line.y1).toBeGreaterThan(nearMiddle.y + nearMiddle.height)
    expect(line.y1).toBeLessThan(farMiddle.y)
  })

  it('keeps the fence inside the gap however narrow it is', () => {
    // Hugging either side by the full offset would put the fence inside a
    // zone once the gap is narrower than twice the offset, so the offset is
    // clamped and the fence stays between the two zones at every width.
    for (let gap = 1; gap <= 24; gap += 1) {
      const source = zone(0, 0, 100, 200)
      const target = zone(100 + gap, 0, 200, 200)
      const line = boundaryLine(source, target)!
      expect(line.x1).toBeGreaterThan(100)
      expect(line.x1).toBeLessThan(100 + gap)
    }
  })

  it('never runs past the facing sides of either zone', () => {
    const a = zone(0, 0)
    const b = zone(400, 40)
    const line = boundaryLine(a, b)!
    expect(line.y1).toBeGreaterThanOrEqual(Math.max(a.y, b.y))
    expect(line.y2).toBeLessThanOrEqual(Math.min(a.y + a.height, b.y + b.height))
  })
})
