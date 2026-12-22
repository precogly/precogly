/** The realistic look's materials, under the names the castle view uses. */
import type * as THREE from 'three'
import { M, cloth, court, lineMat, muted, roadEdge } from './kit.js'

const blades = new Map<string, THREE.MeshStandardMaterial>()

/** Grass in a zone's color. */
function courtBlades(color: string): THREE.MeshStandardMaterial {
  let material = blades.get(color)
  if (!material) {
    material = M.zoneBlades.clone()
    // Cloning leaves out the shader changes.
    material.onBeforeCompile = M.zoneBlades.onBeforeCompile
    material.customProgramCacheKey = M.zoneBlades.customProgramCacheKey
    material.color = muted(color, 0.35, '#8d8a70')
    blades.set(color, material)
  }
  return material
}

export function realisticMaterials() {
  return {
    grass: M.grass,
    grassBlades: M.blades,
    stone: M.stone,
    stoneTrim: M.stoneDark,
    roadBed: roadEdge.m,
    cobble: M.cobble,
    dark: M.dark,
    iron: M.iron,
    beam: M.beam,
    beamDark: M.beamDark,
    cloth,
    court,
    courtBlades,
    roadLine: lineMat,
  }
}
