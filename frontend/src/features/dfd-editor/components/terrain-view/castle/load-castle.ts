import { flowColor } from '../scene-helpers'
import type { CastleLayout } from './castle-layout'
import { CASTLE_STEPS, type CastleProgress } from './castle-progress'
import { prepareZoneModel } from './kit-castle'
import { castleMaterials } from './kit-materials'
import { cartModel, componentModels, treeModels } from './kit-models'
import { missingTextures, paintTextures } from './realistic/paint-textures'
import { CASTLE_STYLE } from './style'

/** Lets the page draw and answer before the next piece of work. */
export const breathe = () => new Promise<void>((resolve) => setTimeout(resolve))

interface Task {
  step: string
  run: () => void
}

/** Shares of the progress bar, after how long each part takes. */
const TEXTURE_SHARE = 3
const SCENE_SHARE = 4

/**
 * Prepares everything the scene needs, in small pieces, and reports what is
 * really done. What was prepared before is kept, so opening again is quick.
 * The last share is for the first picture, which the scene itself reports.
 */
export async function loadCastle(
  layout: CastleLayout,
  onProgress: (progress: CastleProgress) => void,
  signal: AbortSignal
): Promise<void> {
  const textures = CASTLE_STYLE === 'realistic' ? missingTextures(layout.zones.map(({ zone }) => zone.color)) : []
  const shapes = new Set(layout.components.map(({ component }) => component.shape))
  const cartColors = new Set(layout.roads.map(({ flow }) => flowColor(flow)))
  const tasks: Task[] = [
    { step: CASTLE_STEPS.models, run: () => void castleMaterials() },
    ...[...shapes].map((shape) => ({ step: CASTLE_STEPS.models, run: () => void componentModels[shape]() })),
    ...[...cartColors].map((color) => ({ step: CASTLE_STEPS.models, run: () => void cartModel(color) })),
    ...treeModels.map((tree) => ({ step: CASTLE_STEPS.models, run: () => void tree() })),
    ...layout.zones.map((castle) => ({ step: CASTLE_STEPS.walls, run: () => void prepareZoneModel(castle, layout) })),
  ]
  const total = textures.length * TEXTURE_SHARE + tasks.length + SCENE_SHARE
  let finished = 0
  const report = (step: string) => onProgress({ done: finished / total, step })

  if (textures.length > 0) {
    report(CASTLE_STEPS.textures)
    await paintTextures(
      textures,
      () => {
        finished += TEXTURE_SHARE
        report(CASTLE_STEPS.textures)
      },
      signal
    )
  }
  for (const { step, run } of tasks) {
    report(step)
    await breathe()
    if (signal.aborted) return
    run()
    finished++
  }
  report(CASTLE_STEPS.scene)
  await breathe()
}
