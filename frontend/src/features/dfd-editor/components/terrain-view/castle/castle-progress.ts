/** How far the castle view is with loading. */
export interface CastleProgress {
  /** From 0 to 1. At 1 the first picture is on screen. */
  done: number
  step: string
}

export const CASTLE_STEPS = {
  open: 'Unrolling the map',
  textures: 'Cutting stone and wood',
  models: 'Building houses and mines',
  walls: 'Raising the walls',
  scene: 'Opening the gates',
} as const
