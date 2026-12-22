import { lazy } from 'react'

/** The 3D scene, split into its own chunk so three.js loads only when the view opens. */
export const LazyTerrainView = lazy(() => import('./TerrainView'))

/** The same diagram as a small medieval town. A chunk of its own, loaded only when chosen. */
export const LazyCastleView = lazy(() => import('./castle/CastleView'))

/** The castle view with its loading screen, also loaded only when chosen. */
export const LazyCastleStage = lazy(() => import('./castle/CastleStage'))
