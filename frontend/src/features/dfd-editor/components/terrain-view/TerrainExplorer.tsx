import { Suspense, useMemo, useState } from 'react'
import { Box, Loader2, Pencil, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { DiagramEdge, DiagramNode } from '../../types'
import { THREAT_LEVEL_COLORS, buildTerrainLayout, summarizeThreats, type ThreatLevel } from './terrain-layout'
import { LazyTerrainView } from './lazy'
import { useTechnologyIconLookup } from '../../api/component-library'
import type { TerrainSelection } from './TerrainView'

/**
 * A threat as the 3D view needs it. Each editor maps its own threat model
 * (guest file or signed-in API) into this shape.
 */
export interface TerrainThreat {
  id: string
  /** Display number, such as T3. */
  number: string
  name: string
  level: ThreatLevel
  status: string
  /** Tailwind classes for the status badge. */
  statusClassName?: string
  category?: string
  /** Canvas ids (node or edge) the threat sits on. */
  targetIds: string[]
}

interface TerrainExplorerProps {
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  threats: TerrainThreat[]
  /** Leave 3D and select this element in the 2D editor. */
  onEditIn2D: (selection: TerrainSelection) => void
}

const LEGEND = [
  { color: '#64748b', label: 'Flow inside one zone' },
  { color: '#f59e0b', label: 'Encrypted flow crossing a boundary' },
  { color: '#ef4444', label: 'Unencrypted flow crossing a boundary', dashed: true },
]

export type ViewMode = '2d' | '3d'

/** The "2D edit / 3D explore" switch floating over the top of the canvas. */
export function ViewModeToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const option = (value: ViewMode, label: string, Icon: typeof Box) => (
    <button
      type="button"
      onClick={() => onChange(value)}
      aria-pressed={mode === value}
      className={cn(
        'flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors',
        mode === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  )
  return (
    <div
      className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 gap-0.5 rounded-md border bg-background/95 p-0.5 shadow-sm"
      data-testid="view-mode-toggle"
    >
      {option('2d', '2D edit', Square)}
      {option('3d', '3D explore', Box)}
    </div>
  )
}

/**
 * The read-only 3D view with its legend and a card listing the threats on
 * whatever is clicked. Shared by the guest and the signed-in editor.
 */
export function TerrainExplorer({ nodes, edges, threats, onEditIn2D }: TerrainExplorerProps) {
  const [selected, setSelected] = useState<TerrainSelection | null>(null)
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

  const selectedName = useMemo(() => {
    if (!selected) return ''
    const node = nodes.find((candidate) => candidate.id === selected.id)
    if (node) return node.data.label || node.type || 'Element'
    const edge = edges.find((candidate) => candidate.id === selected.id)
    return (typeof edge?.data?.label === 'string' && edge.data.label) || 'Data flow'
  }, [selected, nodes, edges])

  const selectedThreats = useMemo(
    () => (selected ? threats.filter((threat) => threat.targetIds.includes(selected.id)) : []),
    [selected, threats]
  )

  const isEmpty = layout.components.length === 0 && layout.zones.length === 0

  return (
    <div className="relative h-full w-full" data-testid="terrain-view">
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
          <LazyTerrainView layout={layout} selected={selected} onSelect={setSelected} showLabels={showLabels} />
        </Suspense>
      )}

      {/* Legend and hints */}
      <div className="absolute bottom-3 left-3 rounded-md border bg-background/90 p-2 text-[11px] shadow-sm">
        <div className="mb-1 font-semibold">3D view (read only)</div>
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
          Taller terrace = higher trust. Drag to orbit, right-drag to pan, scroll to zoom.
        </div>
        <label className="mt-1 flex items-center gap-1.5">
          <input type="checkbox" checked={showLabels} onChange={(event) => setShowLabels(event.target.checked)} />
          Show all labels
        </label>
      </div>

      {/* Selection card */}
      {selected && (
        <div className="absolute right-3 top-3 w-80 max-h-[calc(100%-1.5rem)] overflow-auto rounded-md border bg-background/95 p-3 shadow-lg">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{selected.kind}</div>
              <div className="font-semibold leading-tight">{selectedName}</div>
            </div>
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelected(null)} aria-label="Close">
              <X className="h-4 w-4" />
            </Button>
          </div>

          {selectedThreats.length === 0 ? (
            <p className="text-sm text-muted-foreground">No threats on this element yet.</p>
          ) : (
            <ul className="space-y-2">
              {selectedThreats.map((threat) => (
                <li key={threat.id} className="rounded border p-2 text-sm">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: THREAT_LEVEL_COLORS[threat.level] }}
                      title={threat.level}
                    />
                    <span className="font-mono text-xs text-muted-foreground">{threat.number}</span>
                    <span className="font-medium">{threat.name}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {threat.category && (
                      <Badge variant="outline" className="text-[10px]">
                        {threat.category}
                      </Badge>
                    )}
                    <Badge className={cn('text-[10px]', threat.statusClassName)}>{threat.status}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <Button size="sm" className="mt-3 w-full" onClick={() => onEditIn2D(selected)}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit in 2D
          </Button>
        </div>
      )}
    </div>
  )
}
