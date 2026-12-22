/**
 * The castle view's own low-poly models: a workshop, a gold mine, a knight, a
 * clockwork engine, a cart and trees. All designed for Precogly and built from
 * simple shapes. Every model stands on y = 0 and faces +z.
 *
 * Swapping the look of the castle view means swapping these models, the walls
 * (kit-castle.ts) and the materials (kit-materials.ts).
 */
import * as THREE from 'three'
import type { ComponentShape } from '../terrain-layout'
import { castleMaterials, seededRandom } from './kit-materials'
import { Masonry, at, bake, box, cylinder, group, mesh, outline, spinning, type Model, type Triple } from './kit-shapes'
import * as kit from './realistic/kit.js'
import { CASTLE_STYLE } from './style'

const ALONG_X: Triple = [0, 0, Math.PI / 2]
const ALONG_Z: Triple = [Math.PI / 2, 0, 0]

function sphere(radius: number, material: THREE.Material, position: Triple, squash = 1): THREE.Mesh {
  const result = mesh(new THREE.SphereGeometry(radius, 16, 12), material, position)
  result.scale.y = squash
  return result
}

function gear(radius: number, teeth: number, material: THREE.Material): THREE.Group {
  const steps = teeth * 4
  const shape = outline(
    Array.from({ length: steps }, (_, i): [number, number] => {
      const angle = (i / steps) * Math.PI * 2
      const reach = i % 4 < 2 ? radius : radius * 0.8
      return [Math.cos(angle) * reach, Math.sin(angle) * reach]
    })
  )
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    const hole = new THREE.Path()
    hole.absarc(Math.cos(angle) * radius * 0.46, Math.sin(angle) * radius * 0.46, radius * 0.16, 0, Math.PI * 2)
    shape.holes.push(hole)
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false, curveSegments: 6 })
  geometry.translate(0, 0, -0.045)
  return group(mesh(geometry, material), cylinder([radius * 0.16, radius * 0.16, 0.16], castleMaterials().iron, [0, 0, 0], ALONG_Z))
}

function wheel(radius: number): THREE.Group {
  const M = castleMaterials()
  const result = group(
    mesh(new THREE.TorusGeometry(radius, radius * 0.16, 6, 18), M.beam),
    cylinder([radius * 0.2, radius * 0.2, 0.07], M.iron, [0, 0, 0], ALONG_Z)
  )
  for (let i = 0; i < 4; i++) {
    result.add(box([radius * 1.9, radius * 0.13, 0.03], M.beam, [0, 0, 0], [0, 0, (i * Math.PI) / 4]))
  }
  return result
}

function gableRoof(width: number, height: number, depth: number, material: THREE.Material): THREE.Group {
  const M = castleMaterials()
  const result = new THREE.Group()
  const slope = Math.atan2(height, depth / 2)
  const length = Math.hypot(height, depth / 2) + 0.16
  for (const side of [-1, 1]) {
    const center: Triple = [0, height / 2 - 0.03, (side * (depth / 2 + 0.06)) / 2]
    result.add(box([width + 0.3, 0.07, length], material, center, [side * slope, 0, 0]))
  }
  const triangle = outline([[-depth / 2, 0], [depth / 2, 0], [0, height]])
  const gable = new THREE.ExtrudeGeometry(triangle, { depth: width, bevelEnabled: false })
  gable.translate(0, 0, -width / 2)
  gable.rotateY(Math.PI / 2)
  result.add(mesh(gable, M.plaster), cylinder([0.05, 0.05, width + 0.34], M.beamDark, [0, height + 0.02, 0], ALONG_X, 8))
  return result
}

function workshop(): THREE.Group {
  const M = castleMaterials()
  const result = group(
    new Masonry()
      .block([1.5, 0.5, 1.05], [0, 0.25, 0])
      .block([0.66, 0.34, 0.7], [-1.0, 0.17, 0.1])
      .block([0.3, 1.75, 0.3], [0.46, 0.88, -0.36])
      .block([0.4, 0.1, 0.4], [0.46, 1.75, -0.36])
      .build(M.stone),
    box([1.46, 0.42, 1.0], M.plaster, [0, 0.7, 0]),
    at(gableRoof(1.46, 0.56, 1.04, M.roof('#4f86d9')), [0, 0.92, 0])
  )
  for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) {
    for (const z of [-0.5, 0.5]) result.add(box([0.06, 0.42, 0.06], M.beam, [x, 0.7, z]))
  }
  for (const z of [-0.5, 0.5]) {
    result.add(box([1.52, 0.07, 0.07], M.beam, [0, 0.52, z]), box([1.52, 0.07, 0.07], M.beam, [0, 0.9, z]))
  }
  for (const z of [-0.5, 0, 0.5]) result.add(box([0.07, 0.42, 0.07], M.beam, [0.73, 0.7, z]))

  // A closed door and pale lamp-lit windows. No forge fire: in this view, fire means threats.
  result.add(
    box([0.42, 0.44, 0.05], M.beamDark, [0.08, 0.24, 0.52]),
    box([0.32, 0.38, 0.06], M.wood, [0.08, 0.2, 0.525]),
    sphere(0.02, M.brass, [0.19, 0.2, 0.565]),
    box([0.17, 0.17, 0.04], M.lamp, [-0.18, 0.71, 0.505]),
    box([0.17, 0.17, 0.04], M.lamp, [0.54, 0.71, 0.505]),
    box([0.04, 0.17, 0.2], M.lamp, [0.745, 0.71, 0.25])
  )
  // The lean-to with the gears.
  result.add(box([0.78, 0.06, 0.95], M.wood, [-1.02, 0.93, 0.08], [0, 0, 0.22]))
  for (const z of [-0.3, 0.46]) result.add(box([0.06, 0.84, 0.06], M.beam, [-1.33, 0.42, z]))
  result.add(
    spinning(at(gear(0.34, 12, M.brass), [-0.98, 0.62, 0.5]), 0.6),
    spinning(at(gear(0.2, 8, M.iron), [-1.38, 0.32, 0.52], [0, 0, 0.2]), -0.9)
  )
  // Anvil, barrel and crate.
  result.add(
    cylinder([0.09, 0.11, 0.16], M.trunk, [0.56, 0.08, 0.82]),
    box([0.26, 0.08, 0.11], M.iron, [0.56, 0.2, 0.82]),
    cylinder([0.1, 0.1, 0.26], M.wood, [0.92, 0.13, 0.3]),
    cylinder([0.105, 0.105, 0.03], M.iron, [0.92, 0.19, 0.3]),
    box([0.22, 0.22, 0.22], M.wood, [0.96, 0.11, -0.05], [0, 0.3, 0])
  )
  return result
}

/** A rock with a rough surface. Equal corners move together, so it stays closed. */
function boulder(radius: number, stretch: number, random: () => number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, 1)
  const position = geometry.attributes.position
  const offsets = new Map<string, number>()
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((value) => value.toFixed(3)).join()
    const offset = offsets.get(key) ?? 0.84 + random() * 0.3
    offsets.set(key, offset)
    position.setXYZ(i, position.getX(i) * offset, position.getY(i) * offset * stretch, position.getZ(i) * offset)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Where the mine's gold lies: x, y, z and size. */
const NUGGETS: Array<[number, number, number, number]> = [
  [-0.62, 0.62, 0.16, 0.13],
  [-0.88, 0.42, 0.16, 0.1],
  [-0.5, 0.36, 0.3, 0.09],
  [0.6, 0.55, 0.16, 0.13],
  [0.86, 0.38, 0.2, 0.1],
  [0.08, 1.12, 0.12, 0.13],
  [-0.2, 1.0, 0.18, 0.1],
  [0.38, 0.98, -0.02, 0.12],
  [1.12, 0.32, -0.1, 0.1],
  // In the cart
  [-0.09, 0.44, 0.96, 0.1],
  [0.09, 0.44, 0.98, 0.1],
  [0, 0.45, 1.13, 0.11],
  [0.01, 0.54, 1.03, 0.09],
  // Beside the rails
  [0.55, 0.07, 0.85, 0.1],
  [0.68, 0.06, 0.72, 0.08],
  [0.6, 0.17, 0.76, 0.08],
]

function goldMine(): THREE.Group {
  const M = castleMaterials()
  const random = seededRandom(12)
  const result = new THREE.Group()
  const rocks: Array<[Triple, number, number, THREE.Material]> = [
    [[0, 0.3, -0.3], 0.78, 1.15, M.rock],
    [[-0.66, 0.15, -0.2], 0.52, 1.05, M.rockDark],
    [[0.7, 0.12, -0.25], 0.54, 1, M.rockDark],
    [[0.32, 0.55, -0.55], 0.48, 1.1, M.rock],
    [[-0.35, 0.5, -0.5], 0.45, 1.2, M.rockDark],
    [[-0.85, 0.05, 0.3], 0.2, 1, M.rock],
    [[0.95, 0.05, 0.25], 0.22, 1, M.rock],
  ]
  for (const [position, radius, stretch, material] of rocks) {
    result.add(mesh(boulder(radius, stretch, random), material, position, [0, random() * 6, 0]))
  }
  // The timbered entrance.
  result.add(
    box([0.62, 0.66, 0.5], M.dark, [0, 0.3, 0.27]),
    box([0.1, 0.72, 0.12], M.beam, [-0.34, 0.36, 0.55]),
    box([0.1, 0.72, 0.12], M.beam, [0.34, 0.36, 0.55]),
    box([0.94, 0.12, 0.16], M.beam, [0, 0.74, 0.55]),
    box([0.8, 0.05, 0.4], M.wood, [0, 0.83, 0.5], [0.18, 0, 0])
  )
  // Rails and a full cart.
  for (const x of [-0.13, 0.13]) result.add(box([0.035, 0.04, 0.95], M.iron, [x, 0.05, 0.95]))
  for (let i = 0; i < 5; i++) result.add(box([0.42, 0.03, 0.08], M.beamDark, [0, 0.025, 0.62 + i * 0.18]))
  result.add(box([0.38, 0.22, 0.42], M.wood, [0, 0.27, 1.05]), box([0.42, 0.035, 0.46], M.iron, [0, 0.38, 1.05]))
  for (const x of [-0.19, 0.19]) {
    for (const z of [0.93, 1.17]) result.add(cylinder([0.07, 0.07, 0.04], M.iron, [x, 0.12, z], ALONG_X))
  }
  for (const [x, y, z, size] of NUGGETS) {
    result.add(mesh(new THREE.DodecahedronGeometry(size, 0), M.gold, [x, y, z], [random() * 3, random() * 3, 0]))
  }
  return result
}

function shield(): THREE.Group {
  const M = castleMaterials()
  const shape = new THREE.Shape()
  shape.moveTo(-0.17, 0.2)
  shape.lineTo(0.17, 0.2)
  shape.lineTo(0.17, -0.02)
  shape.quadraticCurveTo(0.13, -0.2, 0, -0.28)
  shape.quadraticCurveTo(-0.13, -0.2, -0.17, -0.02)
  const plate = (scale: number, depth: number, material: THREE.Material) => {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 })
    geometry.scale(scale, scale, 1)
    return mesh(geometry, material)
  }
  return group(
    plate(1.14, 0.035, M.steel),
    plate(1, 0.05, M.cloth('#22a06b')),
    box([0.06, 0.42, 0.02], M.cloth('#fff4d6'), [0, -0.02, 0.055])
  )
}

function knight(): THREE.Group {
  const M = castleMaterials()
  const cloth = M.cloth('#22a06b')
  const result = new THREE.Group()
  for (const x of [-0.11, 0.11]) {
    result.add(
      cylinder([0.075, 0.085, 0.36], M.steel, [x, 0.22, 0]),
      box([0.14, 0.09, 0.24], M.iron, [x, 0.045, 0.04]),
      sphere(0.085, M.steel, [x, 0.27, 0.04])
    )
  }
  // Tunic, belt and a keystone on the chest.
  const keystone = outline([[-0.06, 0], [0.06, 0], [0.09, 0.14], [-0.09, 0.14]])
  result.add(
    cylinder([0.2, 0.27, 0.3], cloth, [0, 0.48, 0], undefined, 10),
    cylinder([0.225, 0.2, 0.34], cloth, [0, 0.72, 0], undefined, 14),
    cylinder([0.215, 0.215, 0.05], M.beamDark, [0, 0.57, 0]),
    box([0.08, 0.06, 0.04], M.brass, [0, 0.57, 0.21]),
    mesh(new THREE.ShapeGeometry(keystone), M.cloth('#fff4d6'), [0, 0.67, 0.232], [-0.05, 0, 0])
  )
  for (const side of [-1, 1]) {
    result.add(
      sphere(0.12, M.steel, [side * 0.27, 0.86, 0], 0.85),
      cylinder([0.06, 0.06, 0.3], M.steel, [side * 0.33, 0.7, 0.06], [-0.4, 0, side * 0.15]),
      sphere(0.07, M.iron, [side * 0.355, 0.56, 0.14])
    )
  }
  // Helmet, visor and plume.
  result.add(
    cylinder([0.165, 0.17, 0.2], M.steel, [0, 1.03, 0], undefined, 18),
    sphere(0.166, M.steel, [0, 1.13, 0], 0.8),
    box([0.25, 0.035, 0.05], M.dark, [0, 1.08, 0.15]),
    box([0.035, 0.2, 0.05], M.brass, [0, 1.02, 0.16]),
    cylinder([0.185, 0.185, 0.035], M.brass, [0, 0.94, 0], undefined, 18)
  )
  for (let i = 0; i < 6; i++) {
    result.add(sphere(0.075 - i * 0.006, cloth, [0, 1.3 + Math.sin(i * 0.55) * 0.07 - i * 0.02, 0.04 - i * 0.07]))
  }
  // Cape, spear with a pennon, and shield.
  const cape = new THREE.CylinderGeometry(0.22, 0.36, 0.72, 12, 1, true, Math.PI * 0.62, Math.PI * 0.76)
  const pennon = outline([[0, 0], [-0.42, -0.12], [0, -0.24]])
  result.add(
    mesh(cape, cloth, [0, 0.5, -0.05]),
    cylinder([0.02, 0.02, 1.6], M.beam, [-0.38, 0.8, 0.18]),
    mesh(new THREE.ConeGeometry(0.05, 0.18, 4), M.steel, [-0.38, 1.69, 0.18]),
    mesh(new THREE.ShapeGeometry(pennon), cloth, [-0.38, 1.55, 0.18]),
    at(shield(), [0.38, 0.6, 0.22], [0, 0.35, 0])
  )
  return result
}

function clockworkEngine(): THREE.Group {
  const M = castleMaterials()
  const result = group(
    box([1.5, 0.12, 0.8], M.wood, [0, 0.36, 0]),
    box([1.6, 0.08, 0.08], M.beam, [0, 0.3, 0.4]),
    box([1.6, 0.08, 0.08], M.beam, [0, 0.3, -0.4])
  )
  for (const x of [-0.52, 0.52]) {
    for (const z of [-0.5, 0.5]) result.add(at(wheel(0.25), [x, 0.27, z]))
  }
  // Boiler, chimney and pressure dial.
  result.add(cylinder([0.3, 0.3, 0.8], M.copper, [-0.28, 0.74, -0.05], ALONG_X, 22))
  for (const x of [-0.62, -0.28, 0.06]) result.add(cylinder([0.315, 0.315, 0.05], M.brass, [x, 0.74, -0.05], ALONG_X, 22))
  const cap = sphere(0.3, M.copper, [-0.68, 0.74, -0.05])
  cap.scale.x = 0.5
  result.add(
    cap,
    cylinder([0.09, 0.09, 0.55], M.iron, [-0.5, 1.2, -0.05]),
    cylinder([0.16, 0.1, 0.12], M.iron, [-0.5, 1.5, -0.05]),
    cylinder([0.12, 0.12, 0.03], M.brass, [-0.28, 0.8, 0.255], ALONG_Z),
    cylinder([0.1, 0.1, 0.04], M.plaster, [-0.28, 0.8, 0.26], ALONG_Z),
    box([0.09, 0.015, 0.015], M.dark, [-0.26, 0.82, 0.29], [0, 0, 0.7])
  )
  // Timber frame with the beam arm.
  for (const z of [-0.28, 0.2]) {
    result.add(
      box([0.08, 1.15, 0.08], M.beam, [0.38, 0.95, z], [0, 0, 0.16]),
      box([0.08, 1.15, 0.08], M.beam, [0.62, 0.95, z], [0, 0, -0.16])
    )
  }
  result.add(
    cylinder([0.05, 0.05, 0.62], M.iron, [0.5, 1.46, -0.04], ALONG_Z),
    box([1.35, 0.1, 0.12], M.beam, [0.42, 1.52, -0.04], [0, 0, 0.16]),
    box([0.12, 0.24, 0.2], M.iron, [1.02, 1.6, -0.04], [0, 0, 0.16]),
    cylinder([0.022, 0.022, 0.55], M.steel, [-0.12, 1.16, -0.04]),
    spinning(at(gear(0.36, 14, M.brass), [0.34, 0.8, 0.36]), 0.7),
    spinning(at(gear(0.2, 8, M.iron), [0.82, 0.72, 0.37], [0, 0, 0.25]), -1.2)
  )
  return result
}

/** A cart that carries goods in the flow's color. It drives toward +x. */
function cart(color: string): THREE.Group {
  const M = castleMaterials()
  const goods = M.cloth(color)
  const result = group(
    box([0.46, 0.06, 0.28], M.wood, [0, 0.17, 0]),
    box([0.46, 0.12, 0.03], M.wood, [0, 0.25, 0.14]),
    box([0.46, 0.12, 0.03], M.wood, [0, 0.25, -0.14]),
    box([0.03, 0.12, 0.28], M.wood, [-0.22, 0.25, 0]),
    box([0.17, 0.17, 0.17], goods, [-0.08, 0.29, 0]),
    box([0.14, 0.14, 0.14], goods, [0.1, 0.27, 0.02], [0, 0.4, 0]),
    box([0.3, 0.025, 0.025], M.beamDark, [0.36, 0.17, 0])
  )
  for (const x of [-0.14, 0.14]) {
    for (const z of [-0.18, 0.18]) result.add(at(wheel(0.1), [x, 0.11, z]))
  }
  return result
}

function pineTree(): THREE.Group {
  const M = castleMaterials()
  return group(
    cylinder([0.07, 0.1, 0.4], M.trunk, [0, 0.2, 0], undefined, 7),
    mesh(new THREE.ConeGeometry(0.42, 0.6, 8), M.pine, [0, 0.6, 0]),
    mesh(new THREE.ConeGeometry(0.34, 0.52, 8), M.pine, [0, 0.92, 0], [0, 0.4, 0]),
    mesh(new THREE.ConeGeometry(0.22, 0.42, 8), M.pine, [0, 1.24, 0], [0, 0.8, 0])
  )
}

function leafyTree(): THREE.Group {
  const M = castleMaterials()
  return group(
    cylinder([0.07, 0.1, 0.4], M.trunk, [0, 0.2, 0], undefined, 7),
    mesh(new THREE.IcosahedronGeometry(0.38, 1), M.leaves, [0, 0.75, 0]),
    mesh(new THREE.IcosahedronGeometry(0.25, 1), M.leaves, [0.22, 0.6, 0.1]),
    mesh(new THREE.IcosahedronGeometry(0.27, 1), M.leaves, [-0.2, 0.65, -0.08])
  )
}

const realistic = CASTLE_STYLE === 'realistic'

export interface ComponentModel {
  model: Model
  /** Radius on the ground, for rings and click targets. */
  radius: number
  /** The icon and the name hang above this height. */
  height: number
  /** Where white smoke leaves the chimney, if it has one. */
  chimney: Triple | null
  /** Where flames take hold, the first ones first. */
  firePoints: Triple[]
}

function once<T>(create: () => T): () => T {
  let value: T | undefined
  return () => (value ??= create())
}

/** What stands for each component type. */
export const componentModels: Record<ComponentShape, () => ComponentModel> = {
  process: once(() => ({
    model: bake(realistic ? kit.workshop() : workshop()),
    radius: 1.15,
    height: 1.85,
    chimney: [0.46, 1.85, -0.36],
    firePoints: [
      [-0.2, 1.1, 0.42],
      [0.5, 1.05, 0.46],
      [-0.62, 1.25, 0.15],
      [0.12, 1.4, 0.08],
      [-0.95, 0.95, 0.4],
      [0.62, 1.38, 0.08],
      [-0.3, 0.72, 0.62],
      [0.55, 0.72, 0.62],
    ],
  })),
  datastore: once(() => ({
    model: bake(realistic ? kit.mine() : goldMine()),
    radius: 1.15,
    height: 1.35,
    chimney: null,
    firePoints: [
      [-0.3, 0.8, 0.66],
      [0.28, 0.8, 0.66],
      [0, 0.45, 1.16],
      [-0.55, 0.7, 0.32],
      [0.55, 0.65, 0.32],
      [0.05, 1.05, 0.2],
      [-0.85, 0.3, 0.4],
      [0.85, 0.3, 0.4],
    ],
  })),
  // The knight never burns: the fire is around their feet.
  humanActor: once(() => ({
    model: bake(realistic ? kit.knight() : knight()),
    radius: 0.6,
    height: 1.75,
    chimney: null,
    firePoints: [
      [0.62, 0, 0.35],
      [-0.66, 0, 0.3],
      [0.7, 0, -0.15],
      [-0.7, 0, -0.2],
      [0.3, 0, -0.62],
      [-0.3, 0, -0.62],
      [0.36, 0, 0.72],
      [-0.36, 0, 0.72],
    ],
  })),
  systemActor: once(() => ({
    model: bake(realistic ? kit.machine() : clockworkEngine()),
    radius: 0.95,
    height: 1.75,
    chimney: [-0.5, 1.6, -0.05],
    firePoints: [
      [-0.05, 0.95, 0.25],
      [0.5, 0.45, 0.5],
      [-0.6, 0.45, 0.5],
      [0.5, 1.4, 0.1],
      [-0.35, 1.0, 0.2],
      [0.15, 0.42, 0.55],
      [0.95, 1.55, 0.1],
      [-0.7, 0.9, 0.2],
    ],
  })),
}

const carts = new Map<string, Model>()

export function cartModel(color: string): Model {
  let model = carts.get(color)
  if (!model) {
    model = bake(realistic ? kit.wagon(color) : cart(color))
    carts.set(color, model)
  }
  return model
}

export const treeModels = [
  once(() => bake(realistic ? kit.makeTree('pine', 777) : pineTree())),
  once(() => bake(realistic ? kit.makeTree('oak', 777) : leafyTree())),
]
