import { useMemo, useState } from 'react'
import type { TerrainLayout } from '../terrain-layout'
import { buildCastleLayout, type CastleLayout } from './castle-layout'
import { shapeKey } from './shape-key'

/**
 * The castle plan for a diagram. Walls, roads and trees are expensive to
 * build, so the plan is kept while only names, icons or threats change.
 */
export function useCastleLayout(terrain: TerrainLayout): CastleLayout {
  const key = useMemo(() => shapeKey(terrain), [terrain])
  const [built, setBuilt] = useState(() => ({ key, layout: buildCastleLayout(terrain) }))
  if (built.key === key) return built.layout
  const next = { key, layout: buildCastleLayout(terrain) }
  setBuilt(next)
  return next.layout
}
