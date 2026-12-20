import { lazy } from 'react'

/** The 3D scene, split into its own chunk so three.js loads only when the view opens. */
export const LazyTerrainView = lazy(() => import('./TerrainView'))
