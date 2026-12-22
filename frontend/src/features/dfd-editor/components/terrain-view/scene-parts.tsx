/** Scene pieces shared by the 3D views: camera controls and text labels. */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { THREAT_LEVEL_COLORS, type ThreatSummary, type Vec3 } from './terrain-layout'
import { svgDataUrl } from './icon-texture'

// three.js objects here are created and changed inside effects and kept in
// refs, so React never sees them change after a render.

export function Controls({ target, maxDistance }: { target: Vec3; maxDistance: number }) {
  const camera = useThree((state) => state.camera)
  const domElement = useThree((state) => state.gl.domElement)
  const controlsRef = useRef<OrbitControls | null>(null)

  useEffect(() => {
    const controls = new OrbitControls(camera, domElement)
    controls.maxPolarAngle = Math.PI / 2.1
    controls.minDistance = 2
    controls.enableDamping = true
    controlsRef.current = controls
    return () => {
      controls.dispose()
      controlsRef.current = null
    }
  }, [camera, domElement])

  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    controls.target.set(...target)
    controls.maxDistance = maxDistance
    controls.update()
  }, [camera, domElement, target, maxDistance])

  useFrame(() => controlsRef.current?.update())
  return null
}

/**
 * Draws every CSS2DObject in the scene as plain DOM over the canvas. The
 * labels stay real text, so they are crisp and readable at any zoom.
 */
export function LabelLayer() {
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const container = useThree((state) => state.gl.domElement.parentElement)
  const rendererRef = useRef<CSS2DRenderer | null>(null)

  useEffect(() => {
    if (!container) return
    const renderer = new CSS2DRenderer()
    const element = renderer.domElement
    element.style.position = 'absolute'
    element.style.inset = '0'
    element.style.pointerEvents = 'none'
    container.appendChild(element)
    rendererRef.current = renderer
    return () => {
      element.remove()
      rendererRef.current = null
    }
  }, [container])

  useEffect(() => {
    rendererRef.current?.setSize(size.width, size.height)
  }, [container, size])

  useFrame(() => rendererRef.current?.render(scene, camera))
  return null
}

const LABEL_TONES = {
  default: 'bg-background/90 text-foreground border shadow-sm',
  muted: 'bg-background/70 text-muted-foreground',
  zone: 'bg-background/80 text-foreground font-semibold border',
}

/**
 * A text label pinned to a point in the scene. Its content is plain DOM built
 * here, so every string from the diagram goes in as text, never as markup.
 */
export function Label({
  position,
  text,
  detail,
  threat,
  tone = 'default',
  hidden = false,
  iconSvg,
}: {
  position: Vec3
  text: string
  /** An icon shown before the text: the fallback when it cannot be drawn in 3D. */
  iconSvg?: string
  /** A smaller, muted note after the text, such as a trust level. */
  detail?: string
  threat?: ThreatSummary
  tone?: keyof typeof LABEL_TONES
  hidden?: boolean
}) {
  const groupRef = useRef<THREE.Group>(null)
  const objectRef = useRef<CSS2DObject | null>(null)

  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    const object = new CSS2DObject(document.createElement('div'))
    group.add(object)
    objectRef.current = object
    // Removing the object also takes its element out of the page.
    return () => {
      group.remove(object)
      objectRef.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const element = objectRef.current?.element
    if (element) fillLabel(element, { text, detail, threat, tone, hidden, iconSvg })
  }, [text, detail, threat, tone, hidden, iconSvg])

  return <group ref={groupRef} position={position} />
}

function fillLabel(
  element: HTMLElement,
  {
    text,
    detail,
    threat,
    tone,
    hidden,
    iconSvg,
  }: { text: string; detail?: string; threat?: ThreatSummary; tone: keyof typeof LABEL_TONES; hidden: boolean; iconSvg?: string }
) {
  element.className = `whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] leading-tight transition-opacity ${LABEL_TONES[tone]}`
  const parts: Node[] = []
  if (iconSvg) {
    const icon = document.createElement('img')
    icon.className = 'mr-1 inline-block h-3.5 w-3.5 align-text-bottom'
    icon.alt = ''
    icon.src = svgDataUrl(iconSvg)
    parts.push(icon)
  }
  parts.push(document.createTextNode(text))
  if (detail) {
    const span = document.createElement('span')
    span.className = 'ml-1 font-normal text-muted-foreground'
    span.textContent = detail
    parts.push(span)
  }
  if (threat) {
    const pill = document.createElement('span')
    pill.className = 'ml-1 inline-flex items-center rounded-full px-1.5 text-[10px] font-bold text-white'
    pill.style.backgroundColor = THREAT_LEVEL_COLORS[threat.maxLevel]
    pill.textContent = String(threat.count)
    parts.push(pill)
  }
  element.replaceChildren(...parts)
  element.style.opacity = hidden ? '0' : '1'
}
