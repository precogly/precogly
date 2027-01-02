/**
 * The read-only 3D "terrain" view of a DFD. Editing stays in the 2D canvas;
 * this view is for exploring the diagram and where its threats sit.
 *
 * Built on react-three-fiber and three.js's own add-ons (OrbitControls,
 * CSS2DRenderer, Line2), with no helper library on top, to keep the
 * dependency tree small. Loaded lazily (see lazy.ts) so three.js is only
 * downloaded when someone opens the view.
 */
import i18n from '@/i18n'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { useTheme } from 'next-themes'
import {
  THREAT_LEVEL_COLORS,
  type TerrainComponent,
  type TerrainFlow,
  type TerrainLayout,
  type TerrainZone,
  type ThreatSummary,
  type Vec3,
  isUnencryptedCrossing,
} from './terrain-layout'
import { ICON_SIZE, SELECTED_COLOR, flowColor, setPointer, useIconTexture } from './scene-helpers'
import { useSteadyView } from './useSteadyView'
import { Controls, Label, LabelLayer } from './scene-parts'

export interface TerrainSelection {
  id: string
  kind: 'component' | 'zone' | 'flow'
}

export interface TerrainViewProps {
  layout: TerrainLayout
  selected: TerrainSelection | null
  onSelect: (selection: TerrainSelection | null) => void
  /** Show the floating names above components and flows. */
  showLabels?: boolean
}

const COMPONENT_COLORS: Record<TerrainComponent['shape'], string> = {
  process: '#60a5fa',
  datastore: '#a78bfa',
  humanActor: '#34d399',
  systemActor: '#94a3b8',
}

/** Blend a hex color toward white so terraces read as ground, not as paint. */
function soften(hex: string, amount: number): string {
  const color = new THREE.Color(hex)
  color.lerp(new THREE.Color('#ffffff'), amount)
  return `#${color.getHexString()}`
}

function styleLine(material: LineMaterial, color: string, width: number, dashed: boolean) {
  material.color.set(color)
  material.linewidth = width
  material.dashed = dashed
}

// ---------------------------------------------------------------------------
// Scene pieces
// ---------------------------------------------------------------------------

/** A crisp outline along a geometry's hard edges. */
function Outline({ geometry, color }: { geometry: THREE.BufferGeometry; color: string }) {
  const edges = useMemo(() => new THREE.EdgesGeometry(geometry), [geometry])
  useEffect(() => () => edges.dispose(), [edges])
  return (
    <lineSegments geometry={edges}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  )
}

/** A pulsing glow ring and flame over an element with threats: the hotspot marker. */
function ThreatHeat({ threat, position, radius }: { threat: ThreatSummary; position: Vec3; radius: number }) {
  const ring = useRef<THREE.Mesh>(null)
  const flame = useRef<THREE.Mesh>(null)
  const color = THREAT_LEVEL_COLORS[threat.maxLevel]
  const flameHeight = 0.4 + Math.min(threat.count, 6) * 0.15

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime()
    const pulse = 1 + Math.sin(t * 3) * 0.08
    ring.current?.scale.set(pulse, pulse, 1)
    flame.current?.scale.set(1, 1 + Math.sin(t * 7 + position[0]) * 0.12, 1)
  })

  return (
    <group position={position}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[radius * 0.95, radius * 1.25, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={flame} position={[radius * 0.9, flameHeight / 2, -radius * 0.9]}>
        <coneGeometry args={[0.18, flameHeight, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4} />
      </mesh>
    </group>
  )
}

function ZoneMesh({
  zone,
  selected,
  onSelect,
}: {
  zone: TerrainZone
  selected: boolean
  onSelect: (event: ThreeEvent<MouseEvent>) => void
}) {
  const isScope = zone.kind === 'systemScope'
  const geometry = useMemo(
    () => new THREE.BoxGeometry(zone.width, zone.height, zone.depth),
    [zone.width, zone.height, zone.depth]
  )
  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <group>
      <group position={[zone.x, zone.base + zone.height / 2, zone.z]}>
        <mesh geometry={geometry} onClick={onSelect} receiveShadow>
          <meshStandardMaterial
            color={soften(zone.color, isScope ? 0.75 : 0.55)}
            transparent={isScope}
            opacity={isScope ? 0.5 : 1}
          />
        </mesh>
        <Outline geometry={geometry} color={selected ? SELECTED_COLOR : zone.color} />
      </group>
      {zone.threat && (
        <ThreatHeat
          threat={zone.threat}
          position={[zone.x - zone.width / 2 + 0.6, zone.base + zone.height, zone.z - zone.depth / 2 + 0.6]}
          radius={0.35}
        />
      )}
      <Label
        position={[zone.x - zone.width / 2 + 0.2, zone.base + zone.height, zone.z + zone.depth / 2]}
        tone="zone"
        text={zone.label}
        detail={zone.trustLevel !== null ? i18n.t('dfd-editor:terrainView.trust', { level: zone.trustLevel }) : undefined}
        threat={zone.threat}
      />
    </group>
  )
}

function componentGeometry(component: TerrainComponent): THREE.BufferGeometry {
  const footprint = Math.min(component.width, component.depth)
  switch (component.shape) {
    case 'process':
      return new THREE.CylinderGeometry(footprint / 2, footprint / 2, component.height, 32)
    case 'datastore':
      return new THREE.BoxGeometry(component.width, component.height * 0.55, component.depth * 0.7)
    case 'humanActor':
      return new THREE.CapsuleGeometry(Math.min(footprint / 3, 0.35), Math.max(component.height - 0.5, 0.1), 8, 16)
    default:
      return new THREE.BoxGeometry(component.width * 0.8, component.height, component.depth * 0.8)
  }
}

function ComponentMesh({
  component,
  selected,
  showLabel,
  onSelect,
}: {
  component: TerrainComponent
  selected: boolean
  showLabel: boolean
  onSelect: (event: ThreeEvent<MouseEvent>) => void
}) {
  const [hovered, setHovered] = useState(false)
  const geometry = useMemo(() => componentGeometry(component), [component])
  const icon = useIconTexture(component.iconSvg)
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => setPointer(false), [])

  const footprint = Math.min(component.width, component.depth)
  const y =
    component.shape === 'datastore'
      ? component.elevation + component.height * 0.275
      : component.elevation + component.height / 2

  return (
    <group>
      <group position={[component.x, y, component.z]}>
        <mesh
          geometry={geometry}
          onClick={onSelect}
          onPointerOver={(event) => {
            event.stopPropagation()
            setHovered(true)
            setPointer(true)
          }}
          onPointerOut={() => {
            setHovered(false)
            setPointer(false)
          }}
          castShadow
        >
          <meshStandardMaterial
            color={COMPONENT_COLORS[component.shape]}
            emissive={selected || hovered ? SELECTED_COLOR : '#000000'}
            emissiveIntensity={selected ? 0.6 : hovered ? 0.3 : 0}
          />
        </mesh>
        {selected && <Outline geometry={geometry} color={SELECTED_COLOR} />}
      </group>
      {component.threat && (
        <ThreatHeat
          threat={component.threat}
          position={[component.x, component.elevation, component.z]}
          radius={footprint / 2 + 0.1}
        />
      )}
      {icon.texture && (
        <sprite
          position={[component.x, component.elevation + component.height + ICON_SIZE / 2 + 0.15, component.z]}
          scale={[ICON_SIZE, ICON_SIZE, 1]}
          onClick={onSelect}
        >
          <spriteMaterial map={icon.texture} />
        </sprite>
      )}
      <Label
        position={[
          component.x,
          component.elevation + component.height + (icon.texture ? ICON_SIZE + 0.4 : 0.45),
          component.z,
        ]}
        text={component.label}
        threat={component.threat}
        hidden={!(showLabel || hovered || selected)}
        iconSvg={icon.failed ? (component.iconSvg ?? undefined) : undefined}
      />
    </group>
  )
}

/** A packet that travels along the arc from source to target, showing direction. */
function FlowPacket({ curve, color, offset }: { curve: THREE.QuadraticBezierCurve3; color: string; offset: number }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const t = (clock.getElapsedTime() * 0.35 + offset) % 1
    ref.current?.position.copy(curve.getPoint(t))
  })
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.09, 12, 12]} />
      <meshBasicMaterial color={color} />
    </mesh>
  )
}

/** A thick screen-space line along a curve (three's Line2, since WebGL draws plain lines one pixel wide). */
function ArcLine({
  curve,
  color,
  width,
  dashed,
}: {
  curve: THREE.QuadraticBezierCurve3
  color: string
  width: number
  dashed: boolean
}) {
  const groupRef = useRef<THREE.Group>(null)
  const lineRef = useRef<Line2 | null>(null)

  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    const geometry = new LineGeometry()
    geometry.setPositions(curve.getPoints(48).flatMap((point) => [point.x, point.y, point.z]))
    const material = new LineMaterial({ dashSize: 0.3, gapSize: 0.15 })
    const line = new Line2(geometry, material)
    line.computeLineDistances()
    group.add(line)
    lineRef.current = line
    return () => {
      group.remove(line)
      geometry.dispose()
      material.dispose()
      lineRef.current = null
    }
  }, [curve])

  useLayoutEffect(() => {
    const material = lineRef.current?.material
    if (material) styleLine(material, color, width, dashed)
  }, [curve, color, width, dashed])

  return <group ref={groupRef} />
}

function FlowArc({
  flow,
  selected,
  showLabel,
  onSelect,
}: {
  flow: TerrainFlow
  selected: boolean
  showLabel: boolean
  onSelect: (event: ThreeEvent<MouseEvent>) => void
}) {
  const { t } = useTranslation('dfd-editor')
  const [hovered, setHovered] = useState(false)
  const color = flowColor(flow)
  const curve = useMemo(
    () =>
      new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(...flow.start),
        new THREE.Vector3(...flow.control),
        new THREE.Vector3(...flow.end)
      ),
    [flow.start, flow.control, flow.end]
  )
  // A thick invisible tube along the arc makes the thin line easy to click.
  const hitGeometry = useMemo(() => new THREE.TubeGeometry(curve, 32, 0.18, 6, false), [curve])
  useEffect(() => () => hitGeometry.dispose(), [hitGeometry])
  useEffect(() => () => setPointer(false), [])
  const emphasized = selected || hovered

  return (
    <group>
      <ArcLine
        curve={curve}
        color={selected ? SELECTED_COLOR : color}
        width={emphasized ? 4 : flow.crossesBoundary ? 2.5 : 1.5}
        dashed={isUnencryptedCrossing(flow)}
      />
      <mesh
        geometry={hitGeometry}
        onClick={onSelect}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
          setPointer(true)
        }}
        onPointerOut={() => {
          setHovered(false)
          setPointer(false)
        }}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <FlowPacket curve={curve} color={color} offset={(flow.id.length * 0.137) % 1} />
      <Label
        position={flow.apex}
        tone={flow.threat || emphasized ? 'default' : 'muted'}
        text={flow.label || t('flowArc.dataFlow')}
        threat={flow.threat}
        hidden={!(flow.threat || emphasized || (showLabel && flow.label))}
      />
    </group>
  )
}

/**
 * A press that moves farther than this many pixels orbits or pans the view
 * instead of selecting. Clicks on empty space already work this way: fiber only
 * calls onPointerMissed for presses that barely moved.
 */
const DRAG_DISTANCE = 4

export default function TerrainView({ layout, selected, onSelect, showLabels = true }: TerrainViewProps) {
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const view = useSteadyView(layout)
  const [cx, , cz] = view.center
  const distance = view.radius * 1.6 + 6
  const target = useMemo<Vec3>(() => [cx, 0, cz], [cx, cz])

  const select = (selection: TerrainSelection) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    // Letting go over an element after dragging the view around is not a click.
    if (event.delta > DRAG_DISTANCE) return
    onSelect(selected?.id === selection.id ? null : selection)
  }

  return (
    <Canvas
      shadows
      camera={{ position: [cx + distance * 0.35, distance * 0.75, cz + distance * 0.85], fov: 45, near: 0.1, far: 2000 }}
      onPointerMissed={() => onSelect(null)}
    >
      <color attach="background" args={[dark ? '#0b1120' : '#f1f5f9']} />
      <ambientLight intensity={dark ? 0.55 : 0.75} />
      <directionalLight
        position={[cx + 20, 40, cz + 15]}
        intensity={dark ? 1.1 : 1.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
      />
      <hemisphereLight args={[dark ? '#1e293b' : '#ffffff', dark ? '#020617' : '#cbd5e1', 0.4]} />

      {/* Ground: the untrusted outside, at height zero. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} receiveShadow>
        <planeGeometry args={[layout.radius * 6, layout.radius * 6]} />
        <meshStandardMaterial color={dark ? '#111827' : '#e2e8f0'} />
      </mesh>
      <gridHelper
        args={[layout.radius * 6, Math.round(layout.radius * 3), dark ? '#1f2937' : '#cbd5e1', dark ? '#1f2937' : '#cbd5e1']}
        position={[cx, 0, cz]}
      />

      {layout.zones.map((zone) => (
        <ZoneMesh
          key={zone.id}
          zone={zone}
          selected={selected?.id === zone.id}
          onSelect={select({ id: zone.id, kind: 'zone' })}
        />
      ))}
      {layout.components.map((component) => (
        <ComponentMesh
          key={component.id}
          component={component}
          selected={selected?.id === component.id}
          showLabel={showLabels}
          onSelect={select({ id: component.id, kind: 'component' })}
        />
      ))}
      {layout.flows.map((flow) => (
        <FlowArc
          key={flow.id}
          flow={flow}
          selected={selected?.id === flow.id}
          showLabel={showLabels}
          onSelect={select({ id: flow.id, kind: 'flow' })}
        />
      ))}

      <Controls target={target} maxDistance={distance * 4} />
      <LabelLayer />
    </Canvas>
  )
}
