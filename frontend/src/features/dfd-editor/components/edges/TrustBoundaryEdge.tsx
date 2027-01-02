import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  useStore,
  type Edge,
  type EdgeProps,
} from '@xyflow/react'
import { Lock, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BOUNDARY_TYPES } from '@/types/domain'
import { isAuthenticated, requiresAuthorization } from '@/lib/authentication'
import type { TrustBoundaryEdgeData } from '../../types'
import { getBoundaryType } from '../../lib/canvas-defaults'
import { boundaryLine, type BoundaryBox } from '../../lib/boundary-line'

/** The box of a zone, from the diagram store. ``null`` until it is measured. */
function boxOf(
  node:
    | {
        internals?: { positionAbsolute?: { x: number; y: number } }
        measured?: { width?: number; height?: number }
      }
    | undefined,
): BoundaryBox | null {
  const position = node?.internals?.positionAbsolute
  const width = node?.measured?.width
  const height = node?.measured?.height
  if (!position || typeof width !== 'number' || typeof height !== 'number') return null
  return { x: position.x, y: position.y, width, height }
}

type TrustBoundaryEdgeType = Edge<TrustBoundaryEdgeData, 'trustBoundary'>

/**
 * Determine security posture color based on the crossing requirements.
 * - Red: neither authentication nor authorization recorded
 * - Amber: one of the two recorded (partial)
 * - Green: both recorded
 */
function getSecurityColor(hasAuthentication: boolean, hasAuthorization: boolean): string {
  if (hasAuthentication && hasAuthorization) return '#22c55e'
  if (hasAuthentication || hasAuthorization) return '#f59e0b'
  return '#ef4444'
}

/**
 * Boundary edge: a dividing line drawn in the gap between two zones, like a
 * fence between them. The label carries the boundary type ("Network
 * boundary") next to the user's label (plan 11.2).
 */
export const TrustBoundaryEdge = memo(function TrustBoundaryEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: EdgeProps<TrustBoundaryEdgeType>) {
  const hasAuthentication = isAuthenticated(data?.authenticationMethods)
  const hasAuthorization = requiresAuthorization(data?.accessControlMethods)
  const color = getSecurityColor(hasAuthentication, hasAuthorization)
  const boundaryType = getBoundaryType(data)
  const boundaryTypeLabel =
    BOUNDARY_TYPES.find((entry) => entry.value === boundaryType)?.label ?? 'Boundary'

  // The fence goes in the gap between the two zones, kept out of any other
  // zone that sits in it (issue #684, bug 1). Zones are only measurable once
  // React Flow has laid them out, so an unmeasured zone falls back to the
  // midpoint rule below.
  const nodeLookup = useStore((state) => state.nodeLookup)
  const sourceBox = boxOf(nodeLookup.get(source))
  const targetBox = boxOf(nodeLookup.get(target))
  const otherZones: BoundaryBox[] = []
  if (sourceBox && targetBox) {
    nodeLookup.forEach((node, nodeId) => {
      if (nodeId === source || nodeId === target) return
      if (node.type !== 'trustZone') return
      const box = boxOf(node)
      if (box) otherZones.push(box)
    })
  }
  const line = sourceBox && targetBox ? boundaryLine(sourceBox, targetBox, otherZones) : null

  let x1: number
  let y1: number
  let x2: number
  let y2: number
  let labelX: number
  let labelY: number

  if (line) {
    x1 = line.x1
    y1 = line.y1
    x2 = line.x2
    y2 = line.y2
    labelX = line.labelX
    labelY = line.labelY
  } else {
    const dx = targetX - sourceX
    const dy = targetY - sourceY
    const isHorizontalGap = Math.abs(dx) >= Math.abs(dy)

    // Generous extension so the line spans the full height/width of the zones
    const extension = 120

    if (isHorizontalGap) {
      // Zones are side by side: draw a vertical dividing line in the gap
      const midX = (sourceX + targetX) / 2
      x1 = midX
      y1 = Math.min(sourceY, targetY) - extension
      x2 = midX
      y2 = Math.max(sourceY, targetY) + extension
      labelX = midX
      labelY = (sourceY + targetY) / 2 - extension - 20
    } else {
      // Zones are stacked: draw a horizontal dividing line in the gap
      const midY = (sourceY + targetY) / 2
      x1 = Math.min(sourceX, targetX) - extension
      y1 = midY
      x2 = Math.max(sourceX, targetX) + extension
      y2 = midY
      labelX = (sourceX + targetX) / 2
      labelY = midY - 20
    }
  }

  const edgePath = `M ${x1} ${y1} L ${x2} ${y2}`

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className="transition-all"
        style={{
          // Inline so html-to-image keeps the stroke in PNG/SVG exports.
          stroke: selected ? '#2b7fff' : color,
          strokeWidth: selected ? 3 : 2.5,
          strokeDasharray: '10 6',
          strokeLinecap: 'round',
        }}
      />

      <EdgeLabelRenderer>
        <div
          data-id={id}
          className={cn(
            'absolute pointer-events-auto nodrag nopan flex items-center gap-1.5',
            'transform -translate-x-1/2 transition-opacity',
            selected ? 'opacity-100' : 'opacity-70 hover:opacity-100'
          )}
          style={{
            left: labelX,
            top: labelY,
          }}
        >
          {/* Security badge icons */}
          {hasAuthentication && (
            <div
              className="p-1 rounded"
              style={{ backgroundColor: `${color}20`, color }}
              title="Authentication required"
            >
              <Lock className="h-3 w-3" />
            </div>
          )}
          {hasAuthorization && (
            <div
              className="p-1 rounded"
              style={{ backgroundColor: `${color}20`, color }}
              title="Authorization required"
            >
              <ShieldCheck className="h-3 w-3" />
            </div>
          )}

          {/* Boundary type, then the label when there is one */}
          <div
            className="px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap border flex items-center gap-1.5"
            style={{
              backgroundColor: `${color}15`,
              borderColor: color,
              color,
            }}
            data-testid="boundary-label"
          >
            <span
              className="text-[10px] uppercase tracking-wide opacity-80"
              data-testid="boundary-type-label"
            >
              {boundaryTypeLabel}
            </span>
            {data?.label && <span>{data.label}</span>}
          </div>
        </div>
      </EdgeLabelRenderer>
    </>
  )
})
