import type * as THREE from 'three'

import type { TextureName, TexturePixels } from './pixels.js'

type Material = THREE.MeshStandardMaterial
type PerColor<T> = (color: string) => T

export const M: Record<
  'grass' | 'blades' | 'zoneBlades' | 'stone' | 'stoneDark' | 'cobble' | 'dark' | 'iron' | 'beam' | 'beamDark',
  Material
>
export const cloth: PerColor<Material>
export const court: PerColor<Material>
export const lineMat: PerColor<Material>
export const roadEdge: { m: Material }
export const tuftGeo: { g: THREE.BufferGeometry }
export function muted(color: string, amount?: number, towards?: string): THREE.Color

export function workshop(): THREE.Group
export function mine(): THREE.Group
export function knight(): THREE.Group
export function machine(): THREE.Group
export function wagon(color: string): THREE.Group
export function makeTree(kind: 'pine' | 'oak', seed: number): THREE.Group

export class Stone {
  mesh(): THREE.Mesh
}
export function wallRun(stone: Stone, length: number, height: number, transform: THREE.Matrix4): void
export function tower(color: string, height: number, radius: number): THREE.Group
export function gatehouse(color: string, wall: number): THREE.Group

/** Whether a texture still has to be computed. */
export function needsPixels(name: TextureName, color?: string): boolean
/** Hands over pixels computed elsewhere, such as in a worker. */
export function givePixels(name: TextureName, color: string, pixels: TexturePixels): void

/** Sky light and tone mapping. */
export function setup(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void
