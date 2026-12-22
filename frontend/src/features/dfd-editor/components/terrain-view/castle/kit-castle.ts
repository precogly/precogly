/** Walls, towers and gates of a trust zone, the fence of a system scope, and the ground. */
import * as THREE from 'three'
import { flowColor } from '../scene-helpers'
import type { CastleGate, CastleLayout, CastleZone, Side } from './castle-layout'
import { castleMaterials, seededRandom } from './kit-materials'
import * as kit from './realistic/kit.js'
import { CASTLE_STYLE } from './style'
import { Masonry, at, bake, box, cylinder, group, mesh, outline, worldUV, type Model, type Triple } from './kit-shapes'

const realistic = CASTLE_STYLE === 'realistic'
const WALL_THICKNESS = 0.44
const UP = new THREE.Vector3(0, 1, 0)

/** One straight wall along +x with a walkway and battlements. Local +z is outward. */
function wallRun(masonry: Masonry, length: number, height: number, transform: THREE.Matrix4) {
  const block = (size: Triple, position: Triple) => masonry.block(size, position, 0, transform)
  block([length, height, WALL_THICKNESS], [length / 2, height / 2, 0])
  block([length, 0.12, WALL_THICKNESS + 0.1], [length / 2, 0.06, 0])
  block([length, 0.07, WALL_THICKNESS + 0.1], [length / 2, height - 0.05, 0])
  const count = Math.max(1, Math.round(length / 0.42))
  const step = length / count
  for (let i = 0; i < count; i++) {
    block([step * 0.56, 0.2, 0.13], [(i + 0.5) * step, height + 0.1, WALL_THICKNESS / 2 - 0.03])
    block([step * 0.56, 0.1, 0.1], [(i + 0.5) * step, height + 0.05, -WALL_THICKNESS / 2 + 0.03])
  }
}

function flag(color: string, height: number): THREE.Group {
  const M = castleMaterials()
  const shape = outline([[0, 0], [0.46, -0.05], [0.34, -0.15], [0.46, -0.27], [0, -0.3]])
  return group(
    cylinder([0.018, 0.018, height], M.beamDark, [0, height / 2, 0], undefined, 6),
    mesh(new THREE.ShapeGeometry(shape), M.cloth(color), [0.01, height, 0])
  )
}

function tower(color: string, height: number, radius: number): THREE.Group {
  const M = castleMaterials()
  const masonry = new Masonry()
  const drum = (top: number, bottom: number, size: number, y: number) => {
    const geometry = new THREE.CylinderGeometry(top, bottom, size, 8)
    geometry.rotateY(Math.PI / 8)
    geometry.translate(0, y, 0)
    masonry.shape(geometry)
  }
  drum(radius, radius * 1.14, height, height / 2)
  drum(radius * 1.24, radius, 0.14, height + 0.07)
  drum(radius * 1.24, radius * 1.24, 0.1, height + 0.19)
  const size = radius / 0.42
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    const rim: Triple = [Math.sin(angle) * radius * 1.08, height + 0.33, Math.cos(angle) * radius * 1.08]
    masonry.block([0.17 * size, 0.2, 0.2 * size], rim, angle)
  }
  const result = group(
    masonry.build(M.stone),
    cylinder([radius * 0.72, radius * 0.72, 0.3], M.beam, [0, height + 0.4, 0], undefined, 8),
    mesh(new THREE.ConeGeometry(radius * 1.22, radius * 1.35, 8), M.roof(color), [0, height + 0.55 + radius * 0.67, 0]),
    at(flag(color, 0.5), [0, height + 0.5 + radius * 1.3, 0])
  )
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2
    const slit: Triple = [Math.sin(angle) * radius * 1.02, height * 0.6, Math.cos(angle) * radius * 1.02]
    result.add(box([0.07, 0.24, 0.04], M.dark, slit, [0, angle, 0]))
  }
  return result
}

/** Half the width of a gate's archway. */
const ARCH = 0.4

function gatehouse(color: string, wall: number, tunnel: boolean): THREE.Group {
  const M = castleMaterials()
  const width = 1.5
  // The arch needs its own height, however low the wall is.
  const height = Math.max(wall, 0.65) + 0.42
  const shape = outline([[-ARCH, 0], [-width / 2, 0], [-width / 2, height], [width / 2, height], [width / 2, 0], [ARCH, 0]])
  shape.lineTo(ARCH, 0.42)
  shape.absarc(0, 0.42, ARCH, 0, Math.PI, false)
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.72, bevelEnabled: false, curveSegments: 10 })
  body.translate(0, 0, -0.36)
  const masonry = new Masonry().shape(body)
  for (const z of [-0.36, 0.36]) {
    for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) {
      masonry.block([0.28, height + 0.1, 0.16], [x, (height + 0.1) / 2, z])
    }
  }
  for (const z of [-0.3, 0.3]) {
    for (let i = 0; i < 4; i++) {
      masonry.block([0.2, 0.2, 0.16], [-width / 2 + 0.19 + (i * (width - 0.38)) / 3, height + 0.1, z])
    }
  }
  const result = group(masonry.build(M.stone))
  for (const z of [0.375, -0.375]) {
    for (let i = 0; i <= 8; i++) {
      const angle = (i / 8) * Math.PI
      const place: Triple = [Math.cos(angle) * (ARCH + 0.05), 0.42 + Math.sin(angle) * (ARCH + 0.05), z]
      result.add(box([0.13, 0.12, 0.05], M.stoneTrim, place, [0, 0, angle]))
    }
  }
  if (tunnel) {
    // The road passes under this zone, so the arch leads into the dark, not into the yard.
    result.add(box([ARCH * 2, 0.84, 0.3], M.dark, [0, 0.42, -0.2]))
    return result
  }
  // A raised portcullis, and banners in the flow's color.
  for (let i = -2; i <= 2; i++) {
    result.add(box([0.035, 0.3, 0.035], M.iron, [i * 0.15, 0.72 - Math.abs(i) * 0.02, 0]))
  }
  result.add(box([0.7, 0.035, 0.04], M.iron, [0, 0.66, 0]))
  const banner = outline([[-0.11, 0], [0.11, 0], [0.11, -0.5], [0, -0.62], [-0.11, -0.5]])
  for (const z of [0.46, -0.46]) {
    for (const x of [-0.62, 0.62]) {
      result.add(
        mesh(new THREE.ShapeGeometry(banner), M.cloth(color), [x, height - 0.12, z]),
        box([0.28, 0.03, 0.03], M.beamDark, [x, height - 0.11, z])
      )
    }
  }
  return result
}

/** A length of fence along +x. */
function fenceRun(length: number, height: number): THREE.Group {
  const M = castleMaterials()
  const result = new THREE.Group()
  const count = Math.max(1, Math.round(length / 0.9))
  for (let i = 0; i <= count; i++) {
    result.add(box([0.07, height + 0.1, 0.07], M.beam, [(i * length) / count, (height + 0.1) / 2, 0]))
  }
  for (const y of [height * 0.45, height * 0.9]) result.add(box([length, 0.04, 0.03], M.beam, [length / 2, y, 0]))
  return result
}

interface SidePlan {
  /** Which way is outward. */
  x: number
  z: number
  /** The turn that makes local +z point outward. */
  turn: number
  /** Whether local +x then runs with (1) or against (-1) the ground axis along the side. */
  along: 1 | -1
}

const SIDES: Record<Side, SidePlan> = {
  s: { x: 0, z: 1, turn: 0, along: 1 },
  n: { x: 0, z: -1, turn: Math.PI, along: -1 },
  e: { x: 1, z: 0, turn: Math.PI / 2, along: -1 },
  w: { x: -1, z: 0, turn: -Math.PI / 2, along: 1 },
}

/** The walls of a trust zone, or the fence of a system scope, centered on the origin. */
function buildZoneModel(
  { zone, wallHeight, towerRadius, gates }: CastleZone,
  gateColor: (gate: CastleGate) => string
): Model {
  const M = castleMaterials()
  const result = new THREE.Group()
  const masonry = new Masonry()
  const stone = new kit.Stone()
  const walled = zone.kind === 'trustZone'

  for (const [side, { x, z, turn, along }] of Object.entries(SIDES) as Array<[Side, SidePlan]>) {
    const length = x === 0 ? zone.width : zone.depth
    const center = new THREE.Vector3((x * zone.width) / 2, 0, (z * zone.depth) / 2)
    const place = (offset: number) => new THREE.Vector3(offset, 0, 0).applyAxisAngle(UP, turn).add(center)
    const run = (from: number, to: number) => {
      if (to - from < 0.05) return
      const start = place(from)
      if (walled) {
        const transform = new THREE.Matrix4().makeRotationY(turn).setPosition(start)
        if (realistic) kit.wallRun(stone, to - from, wallHeight, transform)
        else wallRun(masonry, to - from, wallHeight, transform)
      } else {
        result.add(at(fenceRun(to - from, wallHeight), start.toArray(), [0, turn, 0]))
      }
    }

    let from = -length / 2
    const openings = gates
      .filter((gate) => gate.side === side)
      .map((gate) => ({ gate, offset: gate.at * along }))
      .sort((a, b) => a.offset - b.offset)
    for (const { gate, offset } of openings) {
      const half = 0.72 * gate.scale
      run(from, offset - half)
      from = offset + half
      if (!walled) continue
      const color = gateColor(gate)
      const built =
        realistic && !gate.tunnel
          ? kit.gatehouse(color, Math.max(wallHeight, 0.65))
          : gatehouse(color, wallHeight, gate.tunnel)
      const house = at(built, place(offset).toArray(), [0, turn, 0])
      house.scale.x = gate.scale
      result.add(house)
    }
    run(from, length / 2)
  }

  if (walled) {
    result.add(realistic ? stone.mesh() : masonry.build(M.stone))
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const corner: Triple = [(x * zone.width) / 2, 0, (z * zone.depth) / 2]
        const height = wallHeight + 0.45
        const built = realistic ? kit.tower(zone.color, height, towerRadius) : tower(zone.color, height, towerRadius)
        result.add(at(built, corner))
      }
    }
  }
  return bake(result)
}

const prepared = new WeakMap<CastleZone, Model>()

/** A zone's walls, towers and gates. Kept as long as the plan it belongs to. */
export function prepareZoneModel(castle: CastleZone, layout: CastleLayout): Model {
  let model = prepared.get(castle)
  if (!model) {
    const colors = new Map(layout.roads.map(({ flow }) => [flow.id, flowColor(flow)]))
    model = buildZoneModel(castle, (gate) => colors.get(gate.flowId) ?? '#64748b')
    prepared.set(castle, model)
  }
  return model
}

/** A flat, level rectangle whose texture does not stretch with its size. */
export function flatGround(width: number, depth: number, scale: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, depth)
  geometry.rotateX(-Math.PI / 2)
  return worldUV(geometry, scale)
}

export function createBlade(): THREE.BufferGeometry {
  if (realistic) return kit.tuftGeo.g.clone()
  const blade = new THREE.ConeGeometry(0.018, 0.13, 3)
  blade.translate(0, 0.06, 0)
  return blade
}

/** Places for tufts of grass over an area: four blades to a tuft, or one upright tuft in the realistic look. */
export function scatterTufts(
  width: number,
  depth: number,
  count: number,
  keep: (x: number, z: number) => boolean = () => true
): THREE.Matrix4[] {
  const random = seededRandom(Math.round(width * 97 + depth * 31))
  const matrices: THREE.Matrix4[] = []
  const helper = new THREE.Object3D()
  const lean = realistic ? 0 : 0.8
  for (let i = 0; i < (realistic ? count * 3 : count); i++) {
    const x = (random() - 0.5) * width
    const z = (random() - 0.5) * depth
    if (!keep(x, z)) continue
    for (let blade = 0; blade < (realistic ? 1 : 4); blade++) {
      helper.position.set(x + (random() - 0.5) * 0.1, 0, z + (random() - 0.5) * 0.1)
      helper.rotation.set((random() - 0.5) * lean, realistic ? random() * 6 : 0, (random() - 0.5) * lean)
      helper.scale.setScalar(0.8 + random() * 0.7)
      helper.updateMatrix()
      matrices.push(helper.matrix.clone())
    }
  }
  return matrices
}
