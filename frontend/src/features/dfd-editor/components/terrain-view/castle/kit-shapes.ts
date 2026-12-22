/** Building blocks for the castle view's models. */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type Triple = [number, number, number]

/** Texture coordinates from world size, so bricks are equally large on every piece. */
export function worldUV(source: THREE.BufferGeometry, scale = 0.5): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source
  const position = geometry.attributes.position
  const uv = new Float32Array(position.count * 2)
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const normal = new THREE.Vector3()
  const edge = new THREE.Vector3()
  for (let i = 0; i < position.count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k))
    normal.subVectors(corners[1], corners[0]).cross(edge.subVectors(corners[2], corners[0]))
    const nx = Math.abs(normal.x)
    const ny = Math.abs(normal.y)
    const nz = Math.abs(normal.z)
    const flat = ny >= nx && ny >= nz
    corners.forEach((corner, k) => {
      uv[(i + k) * 2] = (!flat && nx > nz ? corner.z : corner.x) * scale
      uv[(i + k) * 2 + 1] = (flat ? corner.z : corner.y) * scale
    })
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geometry
}

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  [x, y, z]: Triple = [0, 0, 0],
  rotation?: Triple
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material)
  result.position.set(x, y, z)
  if (rotation) result.rotation.set(...rotation)
  return result
}

export function box([width, height, depth]: Triple, material: THREE.Material, position: Triple, rotation?: Triple): THREE.Mesh {
  return mesh(worldUV(new THREE.BoxGeometry(width, height, depth), 1), material, position, rotation)
}

export function cylinder(
  [top, bottom, height]: Triple,
  material: THREE.Material,
  position: Triple,
  rotation?: Triple,
  segments = 16
): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material, position, rotation)
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const result = new THREE.Group()
  if (children.length > 0) result.add(...children)
  return result
}

/** A flat shape from its corner points. */
export function outline(points: Array<[number, number]>): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
}

/** Places a finished piece, so building code reads top to bottom. */
export function at<T extends THREE.Object3D>(object: T, [x, y, z]: Triple, turn: Triple = [0, 0, 0]): T {
  object.position.set(x, y, z)
  object.rotation.set(...turn)
  return object
}

/** Marks an object to turn around its own z axis, in radians per second. */
export function spinning<T extends THREE.Object3D>(object: T, speed: number): T {
  object.userData.spin = speed
  return object
}

/** Collects stone blocks and joins them into one mesh. */
export class Masonry {
  private readonly blocks: THREE.BufferGeometry[] = []

  block([width, height, depth]: Triple, [x, y, z]: Triple, turn = 0, transform?: THREE.Matrix4) {
    const geometry = new THREE.BoxGeometry(width, height, depth)
    geometry.rotateY(turn)
    geometry.translate(x, y, z)
    if (transform) geometry.applyMatrix4(transform)
    return this.shape(geometry)
  }

  shape(geometry: THREE.BufferGeometry) {
    this.blocks.push(worldUV(geometry))
    return this
  }

  build(material: THREE.Material): THREE.Mesh {
    return mesh(mergeGeometries(this.blocks), material)
  }
}

export interface ModelPart {
  geometry: THREE.BufferGeometry
  material: THREE.Material
}

/** A piece that keeps turning, drawn relative to its own pivot. */
export interface MovingPart {
  parts: ModelPart[]
  pivot: THREE.Matrix4
  /** Radians per second around the pivot's z axis. */
  spin: number
}

export interface Model {
  parts: ModelPart[]
  moving: MovingPart[]
}

/** Joins the meshes under `root` by material, and sets spinning pieces aside. */
function collect(root: THREE.Object3D, toLocal: THREE.Matrix4, spinners: THREE.Object3D[]): ModelPart[] {
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const visit = (object: THREE.Object3D) => {
    if (object !== root && object.userData.spin !== undefined) {
      spinners.push(object)
      return
    }
    if (object instanceof THREE.Mesh) {
      const source = object.geometry as THREE.BufferGeometry
      const geometry = source.index ? source.toNonIndexed() : source.clone()
      // Pieces can only be joined when they carry the same attributes.
      for (const name of Object.keys(geometry.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name)
      }
      if (!geometry.attributes.uv) {
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2))
      }
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, object.matrixWorld))
      const material = object.material as THREE.Material
      const geometries = byMaterial.get(material) ?? []
      geometries.push(geometry)
      byMaterial.set(material, geometries)
    }
    object.children.forEach(visit)
  }
  visit(root)
  return [...byMaterial].map(([material, geometries]) => ({ material, geometry: mergeGeometries(geometries) }))
}

/**
 * Joins a model's meshes into one geometry for each material. A model of a
 * hundred pieces then costs a handful of draw calls, however often it is used.
 */
export function bake(root: THREE.Object3D): Model {
  root.updateMatrixWorld(true)
  const spinners: THREE.Object3D[] = []
  const parts = collect(root, new THREE.Matrix4(), spinners)
  const moving = spinners.map((object): MovingPart => ({
    parts: collect(object, object.matrixWorld.clone().invert(), []),
    pivot: object.matrixWorld.clone(),
    spin: object.userData.spin as number,
  }))
  return { parts, moving }
}

export function disposeModel(model: Model) {
  for (const part of [...model.parts, ...model.moving.flatMap((piece) => piece.parts)]) part.geometry.dispose()
}
