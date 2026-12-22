import type { TerrainLayout } from '../terrain-layout'

/** Fields that change what is written or burning, but not what is built. */
const SURFACE = new Set(['label', 'threat', 'iconSvg'])

/** Equal for two layouts that need the same walls, buildings and roads. */
export function shapeKey(layout: TerrainLayout): string {
  return JSON.stringify(layout, (name, value: unknown) => (SURFACE.has(name) ? undefined : value))
}
