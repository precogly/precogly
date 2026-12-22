/** Flat ribbons that follow a road over the ground. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CastleRoad } from './castle-layout'

export const ROAD_WIDTH = 0.62

/** Points are about 0.17 apart, so this draws dashes of a third of a unit. */
const DASH_POINTS = 2

interface RibbonOptions {
  width: number
  /** Height above the ground. */
  lift: number
  dashed?: boolean
}

/** A ribbon along the road, left out wherever the road is underground. */
export function ribbon(road: CastleRoad, { width, lift, dashed = false }: RibbonOptions): THREE.BufferGeometry {
  const { points, hidden } = road
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  const index: number[] = []
  let travelled = 0
  points.forEach(([x, y, z], i) => {
    const before = points[Math.max(i - 1, 0)]
    const after = points[Math.min(i + 1, points.length - 1)]
    const dx = after[0] - before[0]
    const dz = after[2] - before[2]
    const length = Math.hypot(dx, dz) || 1
    if (i > 0) travelled += Math.hypot(x - before[0], z - before[2])
    for (const side of [-1, 1]) {
      position.push(x - (dz / length) * side * (width / 2), y + lift, z + (dx / length) * side * (width / 2))
      normal.push(0, 1, 0)
      uv.push(side * width * 0.25, travelled * 0.5)
    }
    const last = i === points.length - 1
    const gap = dashed && Math.floor(i / DASH_POINTS) % 2 === 1
    if (last || gap || hidden[i] || hidden[i + 1]) return
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

/** All roads joined into one surface. Each lies a hair higher than the last, so crossings do not flicker. */
export function joinedRoads(roads: CastleRoad[], width: number, lift: number): THREE.BufferGeometry | null {
  if (roads.length === 0) return null
  return mergeGeometries(roads.map((road, index) => ribbon(road, { width, lift: lift + index * 0.0004 })))
}
