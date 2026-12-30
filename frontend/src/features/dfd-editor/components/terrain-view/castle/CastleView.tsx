/**
 * The castle view: the 3D view of a DFD drawn as a small medieval town. Trust
 * zones are castles, data flows are roads with gates, processes are workshops,
 * data stores are gold mines, people are knights and external systems are
 * clockwork engines. Whatever has open threats burns.
 *
 * It shows the same diagram, names, counts and selection as the plain 3D view.
 * Loaded lazily (see ../lazy.ts). Repeated models are instanced and everything
 * that stands still is joined, so a large diagram stays smooth.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import {
  THREAT_LEVEL_COLORS,
  type ComponentShape,
  type TerrainComponent,
  type TerrainFlow,
  type TerrainZone,
  type Vec3,
  isUnencryptedCrossing,
} from '../terrain-layout'
import { ICON_SIZE, SELECTED_COLOR, flowColor, setPointer, useIconTexture } from '../scene-helpers'
import { Controls, Label, LabelLayer } from '../scene-parts'
import type { TerrainSelection, TerrainViewProps } from '../TerrainView'
import { useSteadyView } from '../useSteadyView'
import type { CastleComponent, CastleLayout, CastleRoad, CastleZone } from './castle-layout'
import { CASTLE_STEPS, type CastleProgress } from './castle-progress'
import type { FireLevel } from './fire-level'
import { Fire } from './Fire'
import { burn, type Flame, type SmokeSource } from './fire-sources'
import { createBlade, flatGround, prepareZoneModel, scatterTufts } from './kit-castle'
import { castleMaterials, seededRandom } from './kit-materials'
import { cartModel, componentModels, treeModels } from './kit-models'
import { disposeModel, type ModelPart, type MovingPart, type Triple } from './kit-shapes'
import { setup } from './realistic/kit.js'
import { ROAD_WIDTH, joinedRoads, ribbon } from './road-geometry'
import { CASTLE_STYLE } from './style'
import { useCastleLayout } from './useCastleLayout'
import { breathe } from './load-castle'
import { useCastleLoading } from './useCastleLoading'
import { useReducedMotion } from './useReducedMotion'

export interface CastleViewProps extends TerrainViewProps {
  /** How hard each element burns, by canvas id. Elements that are not listed do not burn. */
  fires: Map<string, FireLevel>
  /** Called while the view loads, and with `done: 1` when its first picture is on screen. */
  onProgress: (progress: CastleProgress) => void
}

/** Click and hover handling shared by everything that can be selected. */
interface Picking {
  onSelect: (selection: TerrainSelection, event: ThreeEvent<MouseEvent>) => void
  onHover: (id: string | null) => void
}

const NO_RAYCAST = () => null

/** A press that moves farther than this many pixels orbits the view. */
const DRAG_DISTANCE = 4

// ---------------------------------------------------------------------------
// Instancing
// ---------------------------------------------------------------------------

function InstancedPart({
  part,
  matrices,
  castShadow = true,
  onPick,
  onHover,
}: {
  part: ModelPart
  matrices: THREE.Matrix4[]
  castShadow?: boolean
  onPick?: (index: number, event: ThreeEvent<MouseEvent>) => void
  onHover?: (index: number | null) => void
}) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [matrices, part])

  const handlers = onPick
    ? {
        onClick: (event: ThreeEvent<MouseEvent>) => event.instanceId !== undefined && onPick(event.instanceId, event),
        onPointerMove: (event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation()
          onHover?.(event.instanceId ?? null)
        },
        onPointerOut: () => onHover?.(null),
      }
    : { raycast: NO_RAYCAST }

  return (
    <instancedMesh
      key={matrices.length}
      ref={ref}
      args={[part.geometry, part.material, matrices.length]}
      dispose={null}
      castShadow={castShadow}
      receiveShadow
      {...handlers}
    />
  )
}

/** Gears: every copy of the piece turns around its own pivot. */
function SpinningPart({ piece, matrices }: { piece: MovingPart; matrices: THREE.Matrix4[] }) {
  const groupRef = useRef<THREE.Group>(null)
  const reducedMotion = useReducedMotion()
  const pivots = useMemo(() => matrices.map((matrix) => matrix.clone().multiply(piece.pivot)), [matrices, piece])

  useFrame(({ clock }) => {
    if (reducedMotion) return
    const turn = new THREE.Matrix4().makeRotationZ(clock.getElapsedTime() * piece.spin)
    const matrix = new THREE.Matrix4()
    for (const child of groupRef.current?.children ?? []) {
      const mesh = child as THREE.InstancedMesh
      pivots.forEach((pivot, index) => mesh.setMatrixAt(index, matrix.multiplyMatrices(pivot, turn)))
      mesh.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group ref={groupRef}>
      {piece.parts.map((part, index) => (
        <InstancedPart key={index} part={part} matrices={pivots} castShadow={false} />
      ))}
    </group>
  )
}

function placement(x: number, y: number, z: number, scale = 1, turn = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale, scale, scale)
  )
}

/** Renders the shadows once instead of every frame: what casts them stands still. */
function StillShadows({ layout }: { layout: CastleLayout }) {
  const get = useThree((state) => state.get)
  useEffect(() => {
    const { shadowMap } = get().gl
    shadowMap.autoUpdate = false
    shadowMap.needsUpdate = true
    return () => {
      shadowMap.autoUpdate = true
    }
  }, [get, layout])
  return null
}

// ---------------------------------------------------------------------------
// Ground, grass and trees
// ---------------------------------------------------------------------------

const CELL = 0.5
const cellKey = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`

/** The ground cells that roads run over, so nothing grows on them. */
function roadCells(roads: CastleRoad[]): Set<string> {
  const cells = new Set<string>()
  for (const road of roads) {
    for (const [x, , z] of road.points) {
      for (const dx of [-CELL, 0, CELL]) {
        for (const dz of [-CELL, 0, CELL]) cells.add(cellKey(x + dx, z + dz))
      }
    }
  }
  return cells
}

function nearZone(layout: CastleLayout, x: number, z: number, margin: number): boolean {
  return layout.zones.some(
    ({ zone }) => Math.abs(x - zone.x) < zone.width / 2 + margin && Math.abs(z - zone.z) < zone.depth / 2 + margin
  )
}

function nearComponent(layout: CastleLayout, x: number, z: number, margin: number): boolean {
  return layout.components.some(({ component }) => Math.hypot(x - component.x, z - component.z) < margin)
}

function Meadow({ layout, cells }: { layout: CastleLayout; cells: Set<string> }) {
  const M = castleMaterials()
  const { center, radius } = layout
  const [cx, , cz] = center
  const size = radius * 2.6 + 10

  const ground = useMemo(() => flatGround(size * 4, size * 4, 0.12), [size])
  const blade = useMemo(() => ({ geometry: createBlade(), material: M.grassBlades }), [M])
  const tufts = useMemo(
    () =>
      scatterTufts(size, size, Math.min(2600, Math.round(size * size)), (x, z) => {
        return !cells.has(cellKey(x + cx, z + cz)) && !nearZone(layout, x + cx, z + cz, 0.4)
      }),
    [layout, cells, size, cx, cz]
  )
  const trees = useMemo(() => {
    const random = seededRandom(33)
    const places: THREE.Matrix4[][] = [[], []]
    const wanted = Math.min(90, Math.round(size * 1.6))
    for (let tries = 0, planted = 0; tries < wanted * 8 && planted < wanted; tries++) {
      const x = cx + (random() - 0.5) * size
      const z = cz + (random() - 0.5) * size
      const crowded = [-1, 0, 1].some((dx) => [-1, 0, 1].some((dz) => cells.has(cellKey(x + dx, z + dz))))
      if (crowded || nearZone(layout, x, z, 1.6) || nearComponent(layout, x, z, 2.4)) continue
      places[random() > 0.35 ? 0 : 1].push(placement(x, 0, z, 0.9 + random() * 0.6, random() * 6))
      planted++
    }
    return places
  }, [layout, cells, size, cx, cz])
  useEffect(() => () => ground.dispose(), [ground])
  useEffect(() => () => blade.geometry.dispose(), [blade])

  return (
    <>
      <mesh geometry={ground} material={M.grass} position={[cx, 0, cz]} dispose={null} receiveShadow />
      <group position={[cx, 0, cz]}>
        <InstancedPart part={blade} matrices={tufts} castShadow={false} />
      </group>
      {trees.map(
        (matrices, kind) =>
          matrices.length > 0 &&
          treeModels[kind]().parts.map((part, index) => <InstancedPart key={`${kind}-${index}`} part={part} matrices={matrices} />)
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Zones
// ---------------------------------------------------------------------------

function Castle({
  castle,
  live,
  layout,
  cells,
  selected,
  picking,
}: {
  castle: CastleZone
  /** The zone as it is now: its name and threats can change after the castle is built. */
  live: TerrainZone
  layout: CastleLayout
  cells: Set<string>
  selected: boolean
  picking: Picking
}) {
  const M = castleMaterials()
  const { zone, floor, wallHeight } = castle
  const model = useMemo(() => prepareZoneModel(castle, layout), [castle, layout])
  const court = useMemo(() => flatGround(zone.width, zone.depth, 0.28), [zone.width, zone.depth])
  const blade = useMemo(() => ({ geometry: createBlade(), material: M.courtBlades(zone.color) }), [M, zone.color])
  const tufts = useMemo(
    () =>
      scatterTufts(
        Math.max(zone.width - 0.8, 0.1),
        Math.max(zone.depth - 0.8, 0.1),
        Math.min(500, Math.round(zone.width * zone.depth * 4)),
        (x, z) =>
          !cells.has(cellKey(x + zone.x, z + zone.z)) &&
          !layout.zones.some(
            (inner) =>
              inner.zone.parentId === zone.id &&
              Math.abs(x + zone.x - inner.zone.x) < inner.zone.width / 2 + 0.3 &&
              Math.abs(z + zone.z - inner.zone.z) < inner.zone.depth / 2 + 0.3
          )
      ),
    [zone, cells, layout]
  )
  useEffect(() => () => disposeModel(model), [model])
  useEffect(() => () => court.dispose(), [court])
  useEffect(() => () => blade.geometry.dispose(), [blade])

  const click = (event: ThreeEvent<MouseEvent>) => picking.onSelect({ id: zone.id, kind: 'zone' }, event)

  return (
    <group position={[zone.x, floor, zone.z]}>
      <mesh geometry={court} material={M.court(zone.color)} dispose={null} receiveShadow onClick={click} />
      {tufts.length > 0 && <InstancedPart part={blade} matrices={tufts} castShadow={false} />}
      {model.parts.map((part, index) => (
        <mesh key={index} geometry={part.geometry} material={part.material} dispose={null} castShadow receiveShadow onClick={click} />
      ))}
      {selected && (
        <mesh position={[0, wallHeight / 2 + 0.1, 0]} raycast={NO_RAYCAST}>
          <boxGeometry args={[zone.width + 0.7, wallHeight + 0.4, zone.depth + 0.7]} />
          <meshBasicMaterial color={SELECTED_COLOR} transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <Label
        position={[-zone.width / 2 + 1, wallHeight + 0.45, zone.depth / 2]}
        tone="zone"
        text={live.label}
        detail={zone.trustLevel !== null ? `trust ${zone.trustLevel}` : undefined}
        threat={live.threat}
      />
    </group>
  )
}

/** Places along the front wall where a zone's fire burns. */
function wallFirePoints({ zone, wallHeight }: CastleZone): Triple[] {
  const y = zone.kind === 'trustZone' ? wallHeight + 0.05 : 0
  const step = Math.min(0.55, zone.width / 10)
  return Array.from({ length: 8 }, (_, index) => [zone.width / 2 - 1 - index * step, y, zone.depth / 2] as Triple)
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** The footprint, in world units, each model is drawn at full size for. */
const NATURAL_SIZE: Record<ComponentShape, number> = { process: 1.8, datastore: 1.7, humanActor: 1.25, systemActor: 1.7 }

function modelScale({ component }: CastleComponent): number {
  const footprint = Math.sqrt(component.width * component.depth)
  return THREE.MathUtils.clamp(footprint / NATURAL_SIZE[component.shape], 0.6, 1.5)
}

/** Every component of one type, drawn together. */
function ComponentCrowd({ shape, members, picking }: { shape: ComponentShape; members: CastleComponent[]; picking: Picking }) {
  const { model } = componentModels[shape]()
  const matrices = useMemo(
    () => members.map((member) => placement(member.component.x, member.floor, member.component.z, modelScale(member))),
    [members]
  )
  return (
    <>
      {model.parts.map((part, index) => (
        <InstancedPart
          key={index}
          part={part}
          matrices={matrices}
          onPick={(member, event) => picking.onSelect({ id: members[member].component.id, kind: 'component' }, event)}
          onHover={(member) => picking.onHover(member === null ? null : members[member].component.id)}
        />
      ))}
      {model.moving.map((piece, index) => (
        <SpinningPart key={index} piece={piece} matrices={matrices} />
      ))}
    </>
  )
}

/** A process that holds other elements: a paved yard, so what stands in it stays visible. */
function Yard({ member, selected, picking }: { member: CastleComponent; selected: boolean; picking: Picking }) {
  const M = castleMaterials()
  const { component, floor } = member
  const paving = useMemo(() => flatGround(component.width, component.depth, 0.5), [component.width, component.depth])
  useEffect(() => () => paving.dispose(), [paving])
  const curb = 0.12
  return (
    <group
      position={[component.x, floor, component.z]}
      onClick={(event) => picking.onSelect({ id: component.id, kind: 'component' }, event)}
    >
      <mesh geometry={paving} material={M.cobble} position={[0, 0.008, 0]} dispose={null} receiveShadow />
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh material={selected ? M.roadLine(SELECTED_COLOR) : M.stoneTrim} position={[0, curb / 2, (side * component.depth) / 2]} dispose={null}>
            <boxGeometry args={[component.width + curb, curb, curb]} />
          </mesh>
          <mesh material={selected ? M.roadLine(SELECTED_COLOR) : M.stoneTrim} position={[(side * component.width) / 2, curb / 2, 0]} dispose={null}>
            <boxGeometry args={[curb, curb, component.depth]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/** A ring on the ground: the worst threat level, or the selection. */
function GroundRing({ position, radius, color, pulse = false }: { position: Vec3; radius: number; color: string; pulse?: boolean }) {
  const ref = useRef<THREE.Mesh>(null)
  const reducedMotion = useReducedMotion()
  useFrame(({ clock }) => {
    if (!pulse || reducedMotion) return
    const size = 1 + Math.sin(clock.getElapsedTime() * 3) * 0.05
    ref.current?.scale.set(size, size, 1)
  })
  return (
    <mesh ref={ref} position={position} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
      <ringGeometry args={[radius * 0.94, radius * 1.08, 48]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  )
}

/** The icon, the name and the rings of one component. */
function ComponentSigns({
  member,
  live,
  fire,
  selected,
  hovered,
  showLabel,
}: {
  member: CastleComponent
  /** The component as it is now, with its current name, icon and threats. */
  live: TerrainComponent
  fire: FireLevel
  selected: boolean
  hovered: boolean
  showLabel: boolean
}) {
  const { component, floor } = member
  const icon = useIconTexture(live.iconSvg)
  const { height, radius } = componentModels[component.shape]()
  const scale = modelScale(member)
  // A tall fire pushes the signs up, so it never covers them.
  const top = floor + (component.hasChildren ? 0.3 : height * scale + Math.max(0, fire - 2) * 0.12)
  const reach = component.hasChildren ? Math.min(component.width, component.depth) / 2 : radius * scale
  return (
    <>
      {live.threat && fire > 0 && (
        <GroundRing
          position={[component.x, floor + 0.04, component.z]}
          radius={reach + 0.15}
          color={THREAT_LEVEL_COLORS[live.threat.maxLevel]}
          pulse
        />
      )}
      {(selected || hovered) && !component.hasChildren && (
        <GroundRing position={[component.x, floor + 0.05, component.z]} radius={reach + 0.4} color={SELECTED_COLOR} />
      )}
      {icon.texture && (
        <sprite
          position={[component.x, top + ICON_SIZE * 0.35 + 0.15, component.z]}
          scale={[ICON_SIZE * 0.7, ICON_SIZE * 0.7, 1]}
          renderOrder={3}
          raycast={NO_RAYCAST}
        >
          <spriteMaterial map={icon.texture} toneMapped={false} />
        </sprite>
      )}
      <Label
        position={[component.x, top + (icon.texture ? ICON_SIZE * 0.7 + 0.4 : 0.3), component.z]}
        text={live.label}
        threat={live.threat}
        hidden={!(showLabel || hovered || selected)}
        iconSvg={icon.failed ? (live.iconSvg ?? undefined) : undefined}
      />
    </>
  )
}

// ---------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------

function RoadSurface({ roads }: { roads: CastleRoad[] }) {
  const M = castleMaterials()
  const surfaces = useMemo(
    () => ({ bed: joinedRoads(roads, ROAD_WIDTH + 0.2, 0.012), top: joinedRoads(roads, ROAD_WIDTH, 0.016) }),
    [roads]
  )
  useEffect(
    () => () => {
      surfaces.bed?.dispose()
      surfaces.top?.dispose()
    },
    [surfaces]
  )
  if (!surfaces.bed || !surfaces.top) return null
  return (
    <>
      <mesh geometry={surfaces.bed} material={M.roadBed} dispose={null} receiveShadow />
      <mesh geometry={surfaces.top} material={M.cobble} dispose={null} receiveShadow />
    </>
  )
}

/** The colored line on a road, its name, and the area that reacts to the mouse. */
function RoadMarking({
  road,
  live,
  index,
  selected,
  hovered,
  showLabel,
  picking,
}: {
  road: CastleRoad
  /** The flow as it is now, with its current name and threats. */
  live: TerrainFlow
  index: number
  selected: boolean
  hovered: boolean
  showLabel: boolean
  picking: Picking
}) {
  const { t } = useTranslation('dfd-editor')
  const M = castleMaterials()
  const { flow } = road
  const emphasized = selected || hovered
  const line = useMemo(
    () =>
      ribbon(road, {
        width: emphasized ? 0.2 : 0.11,
        lift: 0.03 + index * 0.0004,
        dashed: isUnencryptedCrossing(flow),
      }),
    [road, emphasized, index, flow]
  )
  const target = useMemo(() => ribbon(road, { width: ROAD_WIDTH + 0.3, lift: 0.06 }), [road])
  useEffect(() => () => line.dispose(), [line])
  useEffect(() => () => target.dispose(), [target])
  const [x, y, z] = road.points[road.middle]

  return (
    <>
      <mesh
        geometry={line}
        material={M.roadLine(selected ? SELECTED_COLOR : flowColor(flow))}
        dispose={null}
        raycast={NO_RAYCAST}
      />
      {/* Not drawn, but still found by the mouse. */}
      <mesh
        geometry={target}
        material={M.roadBed}
        dispose={null}
        visible={false}
        onClick={(event) => picking.onSelect({ id: flow.id, kind: 'flow' }, event)}
        onPointerOver={(event) => {
          event.stopPropagation()
          picking.onHover(flow.id)
        }}
        onPointerOut={() => picking.onHover(null)}
      />
      <Label
        position={[x, y + 0.85, z]}
        tone={live.threat || emphasized ? 'default' : 'muted'}
        text={live.label || t('roadMarking.dataFlow')}
        threat={live.threat}
        hidden={!(live.threat || emphasized || (showLabel && live.label))}
      />
    </>
  )
}

const CART_SPEED = 0.9

/** Carts that drive from source to target, which shows the direction of each flow. */
function Carts({ color, roads }: { color: string; roads: CastleRoad[] }) {
  const groupRef = useRef<THREE.Group>(null)
  const reducedMotion = useReducedMotion()
  const model = cartModel(color)
  const start = useMemo(() => roads.map((road) => cartPlacement(road, road.points.length * 0.3)), [roads])

  useFrame(({ clock }) => {
    if (reducedMotion) return
    const time = clock.getElapsedTime()
    const matrices = roads.map((road, index) => {
      const length = road.points.length - 1
      // Points are about 0.17 units apart.
      return cartPlacement(road, (time * CART_SPEED * 6 + index * 23) % length)
    })
    for (const child of groupRef.current?.children ?? []) {
      const mesh = child as THREE.InstancedMesh
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
      mesh.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group ref={groupRef}>
      {model.parts.map((part, index) => (
        <CartPart key={index} part={part} matrices={start} />
      ))}
    </group>
  )
}

/** Like InstancedPart, but never culled: carts leave the place they started from. */
function CartPart({ part, matrices }: { part: ModelPart; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.instanceMatrix.needsUpdate = true
  }, [matrices, part])
  return (
    <instancedMesh
      key={matrices.length}
      ref={ref}
      args={[part.geometry, part.material, matrices.length]}
      dispose={null}
      frustumCulled={false}
      raycast={NO_RAYCAST}
    />
  )
}

function cartPlacement(road: CastleRoad, step: number): THREE.Matrix4 {
  const from = Math.min(Math.floor(step), road.points.length - 2)
  const [ax, ay, az] = road.points[from]
  const [bx, by, bz] = road.points[from + 1]
  const part = step - from
  const scale = road.hidden[from] || road.hidden[from + 1] ? 0 : 1
  return placement(
    ax + (bx - ax) * part,
    Math.max(ay, by) + 0.02,
    az + (bz - az) * part,
    scale,
    Math.atan2(-(bz - az), bx - ax)
  )
}

/** Where a flow's burning cart stands: pulled over beside the road's middle, so the road stays readable. */
function stalledCart(road: CastleRoad): { position: Triple; turn: number } {
  const [x, y, z] = road.points[road.middle]
  const next = road.points[Math.min(road.middle + 1, road.points.length - 1)]
  const before = road.points[Math.max(road.middle - 1, 0)]
  const dx = next[0] - before[0]
  const dz = next[2] - before[2]
  const length = Math.hypot(dx, dz) || 1
  const aside = ROAD_WIDTH * 0.75
  return { position: [x - (dz / length) * aside, y + 0.01, z + (dx / length) * aside], turn: Math.atan2(-dz, dx) }
}

const CART_FIRE_POINTS: Triple[] = [
  [0, 0.28, 0.02],
  [-0.14, 0.26, 0.06],
  [0.14, 0.26, 0.04],
  [0, 0.42, 0],
  [0.3, 0, 0.2],
  [-0.3, 0, 0.2],
  [-0.2, 0.36, -0.04],
  [0.2, 0.36, -0.04],
]
const CART_SCALE = 1.35

function StalledCarts({ roads, fires, picking }: { roads: CastleRoad[]; fires: Map<string, FireLevel>; picking: Picking }) {
  const M = castleMaterials()
  return roads.map((road) => {
    const fire = fires.get(road.flow.id) ?? 0
    if (fire === 0) return null
    const { position, turn } = stalledCart(road)
    return (
      <group
        key={road.flow.id}
        position={position}
        rotation={[0, turn, 0]}
        onClick={(event) => picking.onSelect({ id: road.flow.id, kind: 'flow' }, event)}
      >
        {cartModel(flowColor(road.flow)).parts.map((part, index) => (
          <mesh key={index} geometry={part.geometry} material={part.material} scale={CART_SCALE} dispose={null} castShadow />
        ))}
        {fire >= 3 && (
          <mesh material={M.scorch} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} dispose={null}>
            <circleGeometry args={[0.35 + fire * 0.1, 9]} />
          </mesh>
        )}
      </group>
    )
  })
}

// ---------------------------------------------------------------------------
// The scene
// ---------------------------------------------------------------------------

/** All flames and smoke in the town, from threats and from quiet chimneys. */
function collectFire(layout: CastleLayout, fires: Map<string, FireLevel>): { flames: Flame[]; smoke: SmokeSource[] } {
  const flames: Flame[] = []
  const smoke: SmokeSource[] = []
  const add = (level: FireLevel, points: Triple[], origin: Triple, scale: number) => {
    const fire = burn(level, points, origin, scale)
    flames.push(...fire.flames)
    smoke.push(...fire.smoke)
  }
  for (const castle of layout.zones) {
    const { zone, floor } = castle
    add(fires.get(zone.id) ?? 0, wallFirePoints(castle), [zone.x, floor, zone.z], 1)
  }
  for (const member of layout.components) {
    const { component, floor } = member
    const level = fires.get(component.id) ?? 0
    const { firePoints, chimney } = componentModels[component.shape]()
    const scale = modelScale(member)
    const origin: Triple = [component.x, floor, component.z]
    if (component.hasChildren) {
      const edge = firePoints.map((_, index): Triple => [component.width * (0.42 - index * 0.12), 0.1, component.depth / 2])
      add(level, edge, origin, 1)
    } else {
      add(level, firePoints, origin, scale)
      // The chimney only smokes while nothing is wrong, so smoke never hides or fakes a threat.
      if (level === 0 && chimney) {
        const [x, y, z] = chimney
        smoke.push({ position: [origin[0] + x * scale, origin[1] + y * scale, origin[2] + z * scale], size: 0.28 * scale, dark: false })
      }
    }
  }
  for (const road of layout.roads) add(fires.get(road.flow.id) ?? 0, CART_FIRE_POINTS, stalledCart(road).position, CART_SCALE * 0.75)
  return { flames, smoke }
}

const realistic = CASTLE_STYLE === 'realistic'

/** Light from the sky, reflected by the realistic materials. */
function Sky() {
  const get = useThree((state) => state.get)
  useLayoutEffect(() => {
    const { gl, scene } = get()
    setup(gl, scene)
  }, [get])
  return null
}

/** It is always a bright day here, also when the app is in dark mode. */
function Sun({ layout }: { layout: CastleLayout }) {
  const [cx, , cz] = layout.center
  const reach = layout.radius * 1.3 + 3
  const target = useMemo(() => new THREE.Object3D(), [])
  return (
    <>
      <primitive object={target} position={[cx, 0, cz]} />
      <directionalLight
        key={reach}
        target={target}
        position={[cx - reach * 0.8, reach * 1.7, cz + reach * 0.9]}
        color={realistic ? '#ffe7bf' : '#fff0cf'}
        intensity={realistic ? 3.9 : 2.7}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-normalBias={0.03}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-far={reach * 5}
      />
      <hemisphereLight args={['#e6f1ff', '#a99a6a', realistic ? 0.18 : 1.35]} />
    </>
  )
}

/** Every texture the scene's materials use. */
function texturesIn(scene: THREE.Scene): Set<THREE.Texture> {
  const textures = new Set<THREE.Texture>()
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    for (const material of [object.material].flat()) {
      for (const value of Object.values(material as object)) if (value instanceof THREE.Texture) textures.add(value)
    }
  })
  return textures
}

/** Hands shaders and textures to the graphics card bit by bit, before the first picture needs them all at once. */
function WarmUp({ onReady }: { onReady: () => void }) {
  const get = useThree((state) => state.get)
  const ready = useRef(onReady)
  useEffect(() => {
    let stopped = false
    const warmUp = async () => {
      const { gl, scene, camera } = get()
      await gl.compileAsync(scene, camera)
      for (const texture of texturesIn(scene)) {
        if (stopped) return
        gl.initTexture(texture)
        await breathe()
      }
    }
    warmUp()
      // Not fatal: the first picture then does this work itself.
      .catch((error: unknown) => console.error('Could not warm up the castle view', error))
      .finally(() => {
        if (!stopped) ready.current()
      })
    return () => {
      stopped = true
    }
  }, [get])
  return null
}

/** Tells when the scene is on screen: the frame after the first one starts once that is drawn. */
function FirstPicture({ onShown }: { onShown: () => void }) {
  const frames = useRef(0)
  useFrame(() => {
    if (frames.current < 2 && ++frames.current === 2) onShown()
  })
  return null
}

export default function CastleView(props: CastleViewProps) {
  const layout = useCastleLayout(props.layout)
  const loaded = useCastleLoading(layout, props.onProgress)
  return loaded ? <CastleScene {...props} plan={layout} /> : null
}

function CastleScene({
  layout: terrain,
  plan: layout,
  selected,
  onSelect,
  showLabels = true,
  fires,
  onProgress,
}: CastleViewProps & { plan: CastleLayout }) {
  const [warm, setWarm] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const view = useSteadyView(terrain)
  const live = useMemo(
    () => ({
      zones: new Map(terrain.zones.map((zone) => [zone.id, zone])),
      components: new Map(terrain.components.map((component) => [component.id, component])),
      flows: new Map(terrain.flows.map((flow) => [flow.id, flow])),
    }),
    [terrain]
  )
  const cells = useMemo(() => roadCells(layout.roads), [layout])
  const fire = useMemo(() => collectFire(layout, fires), [layout, fires])

  const crowds = useMemo(() => {
    const byShape = new Map<ComponentShape, CastleComponent[]>()
    for (const member of layout.components) {
      if (member.component.hasChildren) continue
      byShape.set(member.component.shape, [...(byShape.get(member.component.shape) ?? []), member])
    }
    return [...byShape]
  }, [layout])
  const traffic = useMemo(() => {
    const byColor = new Map<string, CastleRoad[]>()
    for (const road of layout.roads) {
      if (road.points.length < 2) continue
      byColor.set(flowColor(road.flow), [...(byColor.get(flowColor(road.flow)) ?? []), road])
    }
    return [...byColor]
  }, [layout])

  useEffect(() => () => setPointer(false), [])

  const picking: Picking = {
    onSelect: (selection, event) => {
      event.stopPropagation()
      // Letting go after dragging the view around is not a click.
      if (event.delta > DRAG_DISTANCE) return
      onSelect(selected?.id === selection.id ? null : selection)
    },
    onHover: (id) => {
      setHovered(id)
      setPointer(id !== null)
    },
  }

  const [cx, , cz] = view.center
  const distance = view.radius * 1.4 + 5
  const target = useMemo<Vec3>(() => [cx, 0, cz], [cx, cz])

  return (
    <Canvas
      frameloop={warm ? 'always' : 'never'}
      flat={!realistic}
      shadows="percentage"
      camera={{ position: [cx + distance * 0.3, distance * 0.8, cz + distance * 0.9], fov: 38, near: 0.3, far: 2000 }}
      onPointerMissed={() => onSelect(null)}
    >
      <color attach="background" args={[realistic ? '#5d7432' : '#7cc043']} />
      {realistic && <Sky />}
      <Sun layout={layout} />
      <Meadow layout={layout} cells={cells} />

      {layout.zones.map((castle) => (
        <Castle
          key={castle.zone.id}
          castle={castle}
          live={live.zones.get(castle.zone.id) ?? castle.zone}
          layout={layout}
          cells={cells}
          selected={selected?.id === castle.zone.id}
          picking={picking}
        />
      ))}

      <RoadSurface roads={layout.roads} />
      {layout.roads.map((road, index) => (
        <RoadMarking
          key={road.flow.id}
          road={road}
          live={live.flows.get(road.flow.id) ?? road.flow}
          index={index}
          selected={selected?.id === road.flow.id}
          hovered={hovered === road.flow.id}
          showLabel={showLabels}
          picking={picking}
        />
      ))}
      {traffic.map(([color, roads]) => (
        <Carts key={color} color={color} roads={roads} />
      ))}
      <StalledCarts roads={layout.roads} fires={fires} picking={picking} />

      {crowds.map(([shape, members]) => (
        <ComponentCrowd key={shape} shape={shape} members={members} picking={picking} />
      ))}
      {layout.components.map((member) => (
        <ComponentSigns
          key={member.component.id}
          member={member}
          live={live.components.get(member.component.id) ?? member.component}
          fire={fires.get(member.component.id) ?? 0}
          selected={selected?.id === member.component.id}
          hovered={hovered === member.component.id}
          showLabel={showLabels}
        />
      ))}
      {layout.components
        .filter((member) => member.component.hasChildren)
        .map((member) => (
          <Yard key={member.component.id} member={member} selected={selected?.id === member.component.id} picking={picking} />
        ))}

      <Fire flames={fire.flames} smoke={fire.smoke} />
      <StillShadows layout={layout} />
      <Controls target={target} maxDistance={distance * 4} />
      <LabelLayer />
      <WarmUp onReady={() => setWarm(true)} />
      <FirstPicture onShown={() => onProgress({ done: 1, step: CASTLE_STEPS.scene })} />
    </Canvas>
  )
}
