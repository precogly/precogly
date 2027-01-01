/** Small helpers shared by the 3D views. */
import { useEffect, useState } from 'react'
import type * as THREE from 'three'
import type { TerrainFlow } from './terrain-layout'
import { loadIconTexture } from './icon-texture'

export const SELECTED_COLOR = '#0ea5e9'

const FLOW_COLORS = {
  internal: '#64748b',
  crossingEncrypted: '#f59e0b',
  crossingPlain: '#ef4444',
}

export function flowColor(flow: TerrainFlow): string {
  if (!flow.crossesBoundary || !flow.canBeEncrypted) return FLOW_COLORS.internal
  return flow.encrypted ? FLOW_COLORS.crossingEncrypted : FLOW_COLORS.crossingPlain
}

export function setPointer(active: boolean) {
  document.body.style.cursor = active ? 'pointer' : ''
}

/** World size of the icon tile floating over a component. */
export const ICON_SIZE = 1

/** The texture for a component's icon once it is drawn, and whether drawing it failed. */
export function useIconTexture(svg: string | null): { texture: THREE.Texture | null; failed: boolean } {
  const [state, setState] = useState<{ svg: string; texture: THREE.Texture | null; failed: boolean } | null>(null)

  useEffect(() => {
    if (!svg) return
    let live = true
    loadIconTexture(svg).then(
      (texture) => live && setState({ svg, texture, failed: false }),
      () => live && setState({ svg, texture: null, failed: true })
    )
    return () => {
      live = false
    }
  }, [svg])

  // A result for an icon the component no longer has is stale.
  if (!svg || state?.svg !== svg) return { texture: null, failed: false }
  return { texture: state.texture, failed: state.failed }
}
