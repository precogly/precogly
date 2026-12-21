import { useMemo } from 'react'
import { STRIDE_CONFIG } from '@/types/domain'
import type { DiagramEdge, DiagramNode } from '@/features/dfd-editor/types'
import {
  TerrainExplorer,
  type TerrainSelection,
  type TerrainThreat,
} from '@/features/dfd-editor/components/terrain-view'
import { useGuestEditor } from '../context/GuestEditorContext'
import { STATUS_COLORS, threatDisplayNumber } from '../types'

interface GuestTerrainViewProps {
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  onEditIn2D: (selection: TerrainSelection) => void
}

/** The shared 3D view, fed with the guest file's threats. */
export function GuestTerrainView({ nodes, edges, onEditIn2D }: GuestTerrainViewProps) {
  const guestEditor = useGuestEditor()
  const guestThreats = guestEditor?.threats

  const threats = useMemo<TerrainThreat[]>(
    () =>
      (guestThreats ?? []).map((threat) => ({
        id: threat.id,
        number: threatDisplayNumber(threat),
        name: threat.name,
        level: threat.level,
        status: threat.status,
        statusClassName: STATUS_COLORS[threat.status],
        category: threat.category ? (STRIDE_CONFIG[threat.category]?.label ?? threat.category) : undefined,
        targetIds: threat.targets.map((target) => target.id),
      })),
    [guestThreats]
  )

  return <TerrainExplorer nodes={nodes} edges={edges} threats={threats} onEditIn2D={onEditIn2D} />
}
