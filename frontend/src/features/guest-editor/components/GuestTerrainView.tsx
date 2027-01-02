import { useMemo } from 'react'
import type { DiagramEdge, DiagramNode } from '@/features/dfd-editor/types'
import {
  TerrainExplorer,
  type TerrainSelection,
  type TerrainThreat,
  type ViewMode,
} from '@/features/dfd-editor/components/terrain-view'
import { useGuestEditor } from '../context/GuestEditorContext'

interface GuestTerrainViewProps {
  view: Exclude<ViewMode, '2d'>
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  selected: TerrainSelection | null
  onSelect: (selection: TerrainSelection | null) => void
  onEditIn2D: (selection: TerrainSelection) => void
}

/** The shared 3D view, fed with the guest file's threats. */
export function GuestTerrainView({ view, nodes, edges, selected, onSelect, onEditIn2D }: GuestTerrainViewProps) {
  const guestEditor = useGuestEditor()
  const guestThreats = guestEditor?.threats

  const threats = useMemo<TerrainThreat[]>(
    () =>
      (guestThreats ?? []).map((threat) => ({
        // The 3D view's scale calls the lowest step "info".
        level: threat.level || ('negligible' as const),
        status: threat.status,
        targetIds: threat.targets.map((target) => target.id),
      })),
    [guestThreats]
  )

  return (
    <TerrainExplorer
      view={view}
      nodes={nodes}
      edges={edges}
      threats={threats}
      selected={selected}
      onSelect={onSelect}
      onEditIn2D={onEditIn2D}
    />
  )
}
