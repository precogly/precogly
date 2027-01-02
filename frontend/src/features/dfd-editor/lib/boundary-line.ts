/**
 * Where the dividing line for a trust boundary goes (issue #684, bug 1).
 *
 * A boundary is drawn as a fence in the gap between two zones. The old rule
 * put the fence halfway between the two zones' connection points and ran it
 * 120px past both of them, so when the zones were not neighbours the fence
 * landed inside whatever sat between them: "App to Cloud" cut through Bike
 * Fleet, and "Cloud to Third Parties" fell between Mobile and Bike Fleet.
 *
 * This module places the fence in the gap that separates the two boxes, stops
 * it where the boxes stop facing each other, and keeps it out of any other
 * zone that happens to sit in that gap. Every candidate position is taken from
 * inside the gap itself, so the fence can never land inside either of the two
 * zones it separates. The edge component keeps the old rule as a fallback for
 * a zone whose size is not measured yet, so a boundary never disappears while
 * a diagram is loading.
 */

export interface BoundaryBox {
  x: number
  y: number
  width: number
  height: number
}

export interface BoundaryLine {
  x1: number
  y1: number
  x2: number
  y2: number
  labelX: number
  labelY: number
}

/**
 * Length of the fence when the two zones do not face each other at all (they
 * sit diagonally). A fence there has no shared edge to run along, so it stays
 * short and local to the midpoint instead of reaching across the diagram.
 */
const SHORT_FENCE = 120

/**
 * How far outside a zone the fence sits when the middle of the gap is taken.
 * Clamped to half the gap, so a narrow gap still keeps the fence between the
 * two zones rather than inside one of them.
 */
const HUGGED_OFFSET = 10

/** Positions tried across a gap, as a fraction of it, when the rest are blocked. */
const SCAN_FRACTIONS = [0.25, 0.75]

/** A fence has to pass through a box by at least this much to count as blocked. */
const CLEARANCE = 4

function overlap(lowA: number, highA: number, lowB: number, highB: number): number {
  return Math.min(highA, highB) - Math.max(lowA, lowB)
}

/**
 * How many of these boxes the vertical fence at ``x`` runs through. A fence
 * that passes within ``margin`` of a box's edge counts as inside it, so a scan
 * can ask for a column with room beside the box instead of a sliver.
 */
function blockersVertical(
  x: number,
  top: number,
  bottom: number,
  boxes: BoundaryBox[],
  margin = CLEARANCE,
): number {
  let count = 0
  for (const box of boxes) {
    if (x <= box.x + margin || x >= box.x + box.width - margin) continue
    if (top >= box.y + box.height - CLEARANCE || bottom <= box.y + CLEARANCE) continue
    count += 1
  }
  return count
}

/**
 * How many of these boxes the horizontal fence at ``y`` runs through. A fence
 * that passes within ``margin`` of a box's edge counts as inside it, so a scan
 * can ask for a row with room beside the box instead of a sliver.
 */
function blockersHorizontal(
  y: number,
  left: number,
  right: number,
  boxes: BoundaryBox[],
  margin = CLEARANCE,
): number {
  let count = 0
  for (const box of boxes) {
    if (y <= box.y + margin || y >= box.y + box.height - margin) continue
    if (left >= box.x + box.width - CLEARANCE || right <= box.x + CLEARANCE) continue
    count += 1
  }
  return count
}

/**
 * Pick the position with the fewest boxes in the way, preferring the order the
 * candidates are given in. The middle of the gap is right when nothing else is
 * in it; when something is, the edges and then a couple of points across the
 * gap are tried before falling back to the position that cuts the least.
 */
function clearest(candidates: number[], count: (position: number) => number): number {
  let best = candidates[0]
  let bestCount = count(best)
  for (const candidate of candidates) {
    const hits = count(candidate)
    if (hits === 0) return candidate
    if (hits < bestCount) {
      best = candidate
      bestCount = hits
    }
  }
  return best
}

/**
 * The position nearest the middle of the gap that no box is in the way of,
 * looked for once every candidate is blocked. ``blocked`` is expected to count
 * with room beside each box, so the column it finds is clear rather than a
 * sliver against a zone's edge. Returns ``null`` when the gap has no clear
 * column at all.
 */
function nearestClear(
  gapStart: number,
  gapEnd: number,
  blocked: (position: number) => number,
): number | null {
  const middle = gapStart + (gapEnd - gapStart) / 2
  for (let step = 1; step <= (gapEnd - gapStart) / 2; step += 1) {
    const before = middle - step
    const after = middle + step
    if (before > gapStart && blocked(before) === 0) return before
    if (after < gapEnd && blocked(after) === 0) return after
  }
  return null
}

/**
 * The line for the boundary between two zones, in the same coordinate space as
 * the boxes. ``others`` are the boxes of every other zone on the diagram, used
 * to keep the fence out of them.
 *
 * Returns ``null`` when the two boxes have no gap between them (one contains
 * the other, or they overlap): there is no fence to draw there, and the caller
 * keeps its previous placement.
 */
export function boundaryLine(
  source: BoundaryBox,
  target: BoundaryBox,
  others: BoundaryBox[] = [],
): BoundaryLine | null {
  const a = {
    left: source.x,
    top: source.y,
    right: source.x + source.width,
    bottom: source.y + source.height,
  }
  const b = {
    left: target.x,
    top: target.y,
    right: target.x + target.width,
    bottom: target.y + target.height,
  }

  // How far apart the boxes are on each axis; 0 when their ranges overlap.
  const gapX = Math.max(b.left - a.right, a.left - b.right, 0)
  const gapY = Math.max(b.top - a.bottom, a.top - b.bottom, 0)

  if (gapX === 0 && gapY === 0) return null

  if (gapX >= gapY) {
    // Side by side: a vertical fence in the gap between their facing sides.
    const sourceFirst = a.right <= b.left
    const gapStart = sourceFirst ? a.right : b.right
    const gapEnd = sourceFirst ? b.left : a.left
    const offset = Math.min(HUGGED_OFFSET, (gapEnd - gapStart) / 2)
    const shared = overlap(a.top, a.bottom, b.top, b.bottom)
    let top: number
    let bottom: number
    if (shared > 0) {
      // Stop at the ends of the part where the two zones actually face each
      // other, so the fence does not run on into the zones beside them.
      top = Math.max(a.top, b.top)
      bottom = Math.min(a.bottom, b.bottom)
    } else {
      const centre = (a.top + a.bottom + b.top + b.bottom) / 4
      const length = Math.min(SHORT_FENCE, Math.min(a.bottom - a.top, b.bottom - b.top))
      top = centre - length / 2
      bottom = centre + length / 2
    }
    const span = gapEnd - gapStart
    const boxes = [source, target, ...others]
    const blocked = (position: number) => blockersVertical(position, top, bottom, boxes)
    let x = clearest(
      [
        gapStart + span / 2,
        gapStart + offset,
        gapEnd - offset,
        ...SCAN_FRACTIONS.map((fraction) => gapStart + span * fraction),
      ],
      blocked,
    )
    if (blocked(x) > 0) {
      // Every candidate is blocked. Look for the nearest clear column across
      // the gap before settling for the position that cuts the fewest zones.
      x =
        nearestClear(gapStart, gapEnd, (position) =>
          blockersVertical(position, top, bottom, boxes, -CLEARANCE),
        ) ?? x
    }
    return { x1: x, y1: top, x2: x, y2: bottom, labelX: x, labelY: (top + bottom) / 2 }
  }

  // Stacked: a horizontal fence in the gap between their facing sides.
  const sourceAbove = a.bottom <= b.top
  const gapStart = sourceAbove ? a.bottom : b.bottom
  const gapEnd = sourceAbove ? b.top : a.top
  const offset = Math.min(HUGGED_OFFSET, (gapEnd - gapStart) / 2)
  const shared = overlap(a.left, a.right, b.left, b.right)
  let left: number
  let right: number
  if (shared > 0) {
    left = Math.max(a.left, b.left)
    right = Math.min(a.right, b.right)
  } else {
    const centre = (a.left + a.right + b.left + b.right) / 4
    const length = Math.min(SHORT_FENCE, Math.min(a.right - a.left, b.right - b.left))
    left = centre - length / 2
    right = centre + length / 2
  }
  const span = gapEnd - gapStart
  const boxes = [source, target, ...others]
  const blocked = (position: number) => blockersHorizontal(position, left, right, boxes)
  let y = clearest(
    [
      gapStart + span / 2,
      gapStart + offset,
      gapEnd - offset,
      ...SCAN_FRACTIONS.map((fraction) => gapStart + span * fraction),
    ],
    blocked,
  )
  if (blocked(y) > 0) {
    // Every candidate is blocked. Look for the nearest clear row across the
    // gap before settling for the position that cuts the fewest zones.
    y =
      nearestClear(gapStart, gapEnd, (position) =>
        blockersHorizontal(position, left, right, boxes, -CLEARANCE),
      ) ?? y
  }
  return { x1: left, y1: y, x2: right, y2: y, labelX: (left + right) / 2, labelY: y }
}
