import { useState } from 'react'
import type { TerrainLayout, Vec3 } from './terrain-layout'

interface SteadyView {
  ids: Set<string>
  center: Vec3
  radius: number
}

const idsOf = ({ zones, components }: TerrainLayout) => [...zones, ...components].map((element) => element.id)

/**
 * What the camera looks at. It stays put while someone edits the diagram, and
 * only moves when a different diagram is shown.
 */
export function useSteadyView(layout: TerrainLayout): { center: Vec3; radius: number } {
  const create = (): SteadyView => ({ ids: new Set(idsOf(layout)), center: layout.center, radius: layout.radius })
  const [view, setView] = useState(create)
  if (idsOf(layout).some((id) => view.ids.has(id))) return view
  const next = create()
  if (next.ids.size > 0) setView(next)
  return next
}
