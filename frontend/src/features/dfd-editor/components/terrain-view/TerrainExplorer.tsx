import { Suspense, useMemo, useState, type ReactNode } from 'react'
import { Box, Castle, Loader2, Pencil, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { DiagramEdge, DiagramNode } from '../../types'
import { THREAT_LEVEL_COLORS, buildTerrainLayout, summarizeThreats, type ThreatLevel } from './terrain-layout'
import { LazyCastleStage, LazyTerrainView } from './lazy'
import { useTechnologyIconLookup } from '../../api/component-library'
import type { TerrainSelection } from './TerrainView'

/**
 * A threat as the 3D view needs it. Each editor maps its own threat model
 * (guest file or signed-in API) into this shape.
 */
export interface TerrainThreat {
  level: ThreatLevel
  status: string
  /** Canvas ids (node or edge) the threat sits on. */
  targetIds: string[]
}

interface TerrainExplorerProps {
  /** The plain 3D view, or the same diagram as a medieval town. */
  view: Exclude<ViewMode, '2d'>
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  threats: TerrainThreat[]
  selected: TerrainSelection | null
  /** The editor shows its own edit panel for what is selected. */
  onSelect: (selection: TerrainSelection | null) => void
  /** Leave 3D and show this element in the 2D editor. */
  onEditIn2D: (selection: TerrainSelection) => void
}

const LEGEND = [
  { color: '#64748b', label: 'Flow inside one zone' },
  { color: '#f59e0b', label: 'Encrypted flow crossing a boundary' },
  { color: '#ef4444', label: 'Unencrypted flow crossing a boundary', dashed: true },
]

export type ViewMode = '2d' | '3d' | 'castle'

interface ViewModeToggleProps {
  mode: ViewMode
  onChange: (mode: ViewMode) => void
  /** Also offer the hidden castle view (see useViewMode). */
  showCastle: boolean
}

/** The "2D edit / 3D explore" switch floating over the top of the canvas. */
export function ViewModeToggle({ mode, onChange, showCastle }: ViewModeToggleProps) {
  // The edit panel lies over the 3D views, so there the switch keeps out of its way when space is short.
  const beside3DPanel = mode !== '2d'
  const option = (value: ViewMode, label: string, Icon: typeof Box) => (
    <button
      type="button"
      onClick={() => onChange(value)}
      aria-pressed={mode === value}
      title={label}
      className={cn(
        'flex w-9 items-center justify-center gap-1.5 whitespace-nowrap rounded py-1 text-xs font-medium transition-colors',
        beside3DPanel ? '@3xl:w-28' : '@sm:w-28',
        mode === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className={cn('sr-only', beside3DPanel ? '@3xl:not-sr-only' : '@sm:not-sr-only')}>{label}</span>
    </button>
  )
  return (
    // As wide as the canvas, so the buttons can drop their text when it is narrow.
    <div className="@container pointer-events-none absolute inset-x-0 top-3 z-20 flex">
      <div
        className={cn(
          'pointer-events-auto flex gap-0.5 rounded-md border bg-background/95 p-0.5 shadow-sm',
          beside3DPanel ? 'ml-3 @5xl:mx-auto' : 'mx-auto'
        )}
        data-testid="view-mode-toggle"
      >
        {option('2d', '2D edit', Square)}
        {option('3d', '3D explore', Box)}
        {showCastle && option('castle', 'Castle', Castle)}
      </div>
    </div>
  )
}

/**
 * Holds the editor's edit panel. In 2D the panel sits beside the canvas; in 3D
 * it lies over the view, so opening it never resizes or shifts the picture.
 * Needs a positioned parent.
 */
export function EditPanelSlot({ mode, children }: { mode: ViewMode; children: ReactNode }) {
  return (
    <div
      className={mode === '2d' ? 'contents' : 'absolute inset-y-0 right-0 z-20 shadow-lg empty:hidden'}
      data-edit-panel
    >
      {children}
    </div>
  )
}

/**
 * The 3D view with its legend. Shared by the guest and the signed-in editor,
 * which each show their own edit panel over its right side (see EditPanelSlot).
 * Moving elements and drawing flows is done in 2D.
 */
export function TerrainExplorer({ view, nodes, edges, threats, selected, onSelect, onEditIn2D }: TerrainExplorerProps) {
  const [showLabels, setShowLabels] = useState(true)
  const iconFor = useTechnologyIconLookup()

  const layout = useMemo(
    () =>
      buildTerrainLayout(
        nodes,
        edges,
        summarizeThreats(threats.map((threat) => ({ level: threat.level, targets: threat.targetIds.map((id) => ({ id })) }))),
        iconFor
      ),
    [nodes, edges, threats, iconFor]
  )

  const isEmpty = layout.components.length === 0 && layout.zones.length === 0

  return (
    <div className="relative h-full w-full" data-testid={view === 'castle' ? 'castle-view' : 'terrain-view'}>
      {isEmpty ? (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Add some components in 2D to see them in 3D.
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading 3D view…
            </div>
          }
        >
          {view === 'castle' ? (
            <LazyCastleStage layout={layout} selected={selected} onSelect={onSelect} showLabels={showLabels} threats={threats} />
          ) : (
            <LazyTerrainView layout={layout} selected={selected} onSelect={onSelect} showLabels={showLabels} />
          )}
        </Suspense>
      )}

      {/* Legend and hints */}
      <div className="absolute bottom-3 left-3 max-w-md rounded-md border bg-background/90 p-2 text-[11px] shadow-sm">
        <div className="mb-1 font-semibold">{view === 'castle' ? 'Castle view' : '3D view'}</div>
        {LEGEND.map((item) => (
          <div key={item.label} className="flex items-center gap-2">
            <span
              className="inline-block h-0 w-5 border-t-2"
              style={{ borderColor: item.color, borderStyle: item.dashed ? 'dashed' : 'solid' }}
            />
            {item.label}
          </div>
        ))}
        <div className="mt-1 flex items-center gap-1.5">
          {(['low', 'medium', 'high', 'critical'] as const).map((level) => (
            <span key={level} className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: THREAT_LEVEL_COLORS[level] }} />
              {level}
            </span>
          ))}
        </div>
        <div className="mt-1 text-muted-foreground">
          {view === 'castle'
            ? 'Higher wall = higher trust. More open threats = more fire; smoke only = being mitigated.'
            : 'Taller terrace = higher trust.'}{' '}
          Drag to orbit, right-drag to pan, scroll to zoom. Click to edit; move elements and draw flows in 2D.
        </div>
        <label className="mt-1 flex items-center gap-1.5">
          <input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
          Show all labels
        </label>
      </div>

      {selected && (
        // Left of the edit panel, which is 20rem wide.
        <Button size="sm" className="absolute right-[20.75rem] top-14 shadow-sm" onClick={() => onEditIn2D(selected)}>
          <Pencil className="mr-1.5 h-3.5 w-3.5" /> Show in 2D
        </Button>
      )}
    </div>
  )
}
