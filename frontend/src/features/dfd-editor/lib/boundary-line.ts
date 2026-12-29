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
 * zone that happens to sit in that gap. The edge component keeps the old rule
 * as a fallback for a zone whose size is not measured yet, so a boundary never
 * disappears while a diagram is loading.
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

/** How far outside a zone the fence sits when the middle of the gap is taken. */
const HUGGED_OFFSET = 10

/** A fence has to pass through a box by at least this much to count as blocked. */
const CLEARANCE = 4

function overlap(lowA: number, highA: number, lowB: number, highB: number): number {
  return Math.min(highA, highB) - Math.max(lowA, lowB)
}

function spans(box: BoundaryBox, low: number, high: number): boolean {
  return low < box.y + box.height - CLEARANCE && high > box.y + CLEARANCE
}

function spansHorizontally(box: BoundaryBox, low: number, high: number): boolean {
  return low < box.x + box.width - CLEARANCE && high > box.x + CLEARANCE
}

/** Is the vertical fence at ``x``, running from ``top`` to ``bottom``, inside any of these boxes? */
function blockedVertical(x: number, top: number, bottom: number, others: BoundaryBox[]): boolean {
  return others.some((box) => x > box.x + CLEARANCE && x < box.x + box.width - CLEARANCE && spans(box, top, bottom))
}

/** Is the horizontal fence at ``y``, running from ``left`` to ``right``, inside any of these boxes? */
function blockedHorizontal(y: number, left: number, right: number, others: BoundaryBox[]): boolean {
  return others.some((box) => y > box.y + CLEARANCE && y < box.y + box.height - CLEARANCE && spansHorizontally(box, left, right))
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
    const middle = (Math.min(a.right, b.right) + Math.max(a.left, b.left)) / 2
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
    // A zone between the two takes the middle of the gap. Move the fence to
    // just outside the zone it belongs to rather than through the other one.
    let x = middle
    if (blockedVertical(x, top, bottom, others)) {
      const hugged = sourceFirst ? a.right + HUGGED_OFFSET : a.left - HUGGED_OFFSET
      const otherSide = sourceFirst ? b.left - HUGGED_OFFSET : b.right + HUGGED_OFFSET
      if (!blockedVertical(hugged, top, bottom, others)) x = hugged
      else if (!blockedVertical(otherSide, top, bottom, others)) x = otherSide
    }
    return { x1: x, y1: top, x2: x, y2: bottom, labelX: x, labelY: (top + bottom) / 2 }
  }

  // Stacked: a horizontal fence in the gap between their facing sides.
  const sourceAbove = a.bottom <= b.top
  const middle = (Math.min(a.bottom, b.bottom) + Math.max(a.top, b.top)) / 2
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
  let y = middle
  if (blockedHorizontal(y, left, right, others)) {
    const hugged = sourceAbove ? a.bottom + HUGGED_OFFSET : a.top - HUGGED_OFFSET
    const otherSide = sourceAbove ? b.top - HUGGED_OFFSET : b.bottom + HUGGED_OFFSET
    if (!blockedHorizontal(hugged, left, right, others)) y = hugged
    else if (!blockedHorizontal(otherSide, left, right, others)) y = otherSide
  }
  return { x1: left, y1: y, x2: right, y2: y, labelX: (left + right) / 2, labelY: y }
}
