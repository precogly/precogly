/** Where flames and smoke stand on something that burns, and how many. */
import type { FireLevel } from './fire-level'
import type { Triple } from './kit-shapes'

export interface Flame {
  position: Triple
  size: number
}

export interface SmokeSource {
  position: Triple
  size: number
  /** Dark smoke comes from threats, white smoke from chimneys. */
  dark: boolean
}

const FLAME_COUNT: Record<FireLevel, number> = { 0: 0, 1: 0, 2: 1, 3: 3, 4: 5, 5: 8 }
const FLAME_SIZE: Record<FireLevel, number> = { 0: 0, 1: 0, 2: 0.5, 3: 0.58, 4: 0.72, 5: 0.88 }
const SMOKE_COUNT: Record<FireLevel, number> = { 0: 0, 1: 1, 2: 1, 3: 1, 4: 2, 5: 3 }

/** Flames and smoke for something burning at `level`, from the places it can catch fire. */
export function burn(level: FireLevel, firePoints: Triple[], origin: Triple, scale: number): { flames: Flame[]; smoke: SmokeSource[] } {
  const place = ([x, y, z]: Triple, lift = 0): Triple => [
    origin[0] + x * scale,
    origin[1] + (y + lift) * scale,
    origin[2] + z * scale,
  ]
  return {
    flames: firePoints.slice(0, FLAME_COUNT[level]).map((point, index) => ({
      position: place(point),
      size: FLAME_SIZE[level] * scale * (index % 2 === 0 ? 1 : 0.8),
    })),
    smoke: firePoints.slice(0, SMOKE_COUNT[level]).map((point) => ({
      position: place(point, FLAME_SIZE[level] * 0.7),
      size: (0.5 + level * 0.08) * scale,
      dark: true,
    })),
  }
}
