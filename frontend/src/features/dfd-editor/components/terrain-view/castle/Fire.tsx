/**
 * Fire and smoke. All flames in the scene are one draw call and all smoke is
 * another: each is a flat card that turns to the camera, animated on the
 * graphics card, so a diagram full of fires stays cheap.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Flame, SmokeSource } from './fire-sources'
import { useReducedMotion } from './useReducedMotion'
import type { Triple } from './kit-shapes'

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`

/** Turns a card to the camera and brings it a little closer, so it is not cut off by what is burning. */
const BILLBOARD = /* glsl */ `
  vec4 billboard(vec3 center, vec2 corner, float size) {
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 cameraUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 up = normalize(cameraUp + vec3(0.0, 1.0, 0.0));
    center += normalize(cameraPosition - center) * 0.3 * size;
    return projectionMatrix * viewMatrix * vec4(center + right * corner.x + up * corner.y, 1.0);
  }
`

const FLAME_VERTEX = /* glsl */ `
  attribute float seed;
  varying vec2 vUv;
  varying float vSeed;
  ${BILLBOARD}
  void main() {
    vUv = uv;
    vSeed = seed;
    float size = instanceMatrix[0][0];
    gl_Position = billboard(instanceMatrix[3].xyz, vec2(position.x, (position.y + 0.42) * 1.5) * size, size);
  }
`

const FLAME_FRAGMENT = /* glsl */ `
  uniform float time;
  varying vec2 vUv;
  varying float vSeed;
  ${NOISE}
  void main() {
    float v = vUv.y;
    float turbulence = noise(vec2(vUv.x * 3.0 + vSeed * 17.0, v * 3.0 - time * 2.4 + vSeed * 9.0));
    float flicker = 0.92 + 0.08 * sin(time * 9.0 + vSeed * 40.0);
    float sway = (turbulence - 0.5) * 0.5 * v;
    float width = 0.4 * pow(sin(3.1416 * min(1.0, v * 0.86 / flicker + 0.14)), 0.8) * (1.12 - v * 0.7);
    float edge = abs(vUv.x - 0.5 + sway) / max(width, 0.001) + v * v * turbulence * 0.7;
    float alpha = 1.0 - smoothstep(0.82, 1.0, edge);
    if (alpha < 0.02) discard;
    float heat = 1.0 - smoothstep(0.0, 1.0, edge * 0.75 + v * 0.55);
    vec3 color = mix(vec3(0.82, 0.07, 0.005), vec3(1.0, 0.27, 0.01), smoothstep(0.05, 0.3, heat));
    color = mix(color, vec3(1.0, 0.72, 0.08), smoothstep(0.3, 0.6, heat));
    color = mix(color, vec3(1.0, 0.95, 0.6), smoothstep(0.65, 0.95, heat));
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`

const SMOKE_VERTEX = /* glsl */ `
  uniform float time;
  attribute float seed;
  attribute float dark;
  varying vec2 vUv;
  varying float vSeed;
  varying float vDark;
  varying float vAge;
  ${BILLBOARD}
  void main() {
    vUv = uv;
    vSeed = seed;
    vDark = dark;
    vAge = fract(time * 0.22 + seed);
    float size = instanceMatrix[0][0];
    vec3 center = instanceMatrix[3].xyz;
    center.y += vAge * size * 2.6;
    center.x += vAge * vAge * size * 0.9 + sin(seed * 40.0 + vAge * 4.0) * size * 0.08;
    gl_Position = billboard(center, position.xy * size * (0.45 + vAge * 1.1), size);
  }
`

const SMOKE_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying float vSeed;
  varying float vDark;
  varying float vAge;
  ${NOISE}
  void main() {
    float distance = length(vUv - 0.5) * 2.0;
    float rough = noise(vUv * 4.0 + vSeed * 31.0) * 0.6 + noise(vUv * 9.0 + vSeed * 13.0) * 0.4;
    float body = 1.0 - smoothstep(0.45, 0.95, distance + (rough - 0.5) * 0.5);
    float fade = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.45, 1.0, vAge));
    float alpha = body * fade * mix(0.55, 0.8, vDark);
    if (alpha < 0.01) discard;
    vec3 color = mix(vec3(0.88, 0.87, 0.84), vec3(0.035, 0.032, 0.03), vDark) * (0.8 + rough * 0.5);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`

const PUFFS_PER_SOURCE = 5

interface Card {
  position: Triple
  size: number
  seed: number
  dark: number
}

/** One instanced draw of camera-facing cards with a time-driven shader. */
function Cards({ cards, vertexShader, fragmentShader }: { cards: Card[]; vertexShader: string; fragmentShader: string }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const materialRef = useRef<THREE.ShaderMaterial>(null)
  const reducedMotion = useReducedMotion()
  const uniforms = useMemo(() => ({ time: { value: 1.3 } }), [])
  const geometry = useMemo(() => {
    const plane = new THREE.PlaneGeometry(1, 1)
    plane.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(cards.map((card) => card.seed)), 1))
    plane.setAttribute('dark', new THREE.InstancedBufferAttribute(new Float32Array(cards.map((card) => card.dark)), 1))
    return plane
  }, [cards])
  useEffect(() => () => geometry.dispose(), [geometry])

  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const matrix = new THREE.Matrix4()
    cards.forEach(({ position, size }, index) => {
      mesh.setMatrixAt(index, matrix.makeScale(size, size, size).setPosition(...position))
    })
    mesh.instanceMatrix.needsUpdate = true
  }, [cards])

  useFrame(({ clock }) => {
    if (!reducedMotion && materialRef.current) materialRef.current.uniforms.time.value = clock.getElapsedTime()
  })

  return (
    <instancedMesh
      key={cards.length}
      ref={ref}
      args={[geometry, undefined, cards.length]}
      frustumCulled={false}
      renderOrder={2}
      raycast={() => null}
    >
      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        transparent
        depthWrite={false}
      />
    </instancedMesh>
  )
}

/** A stable pseudo-random number between 0 and 1 for the nth card. */
function seedOf(index: number): number {
  return (index * 0.618034 + 0.13) % 1
}

export function Fire({ flames, smoke }: { flames: Flame[]; smoke: SmokeSource[] }) {
  const flameCards = useMemo(() => flames.map((flame, index): Card => ({ ...flame, seed: seedOf(index), dark: 0 })), [flames])
  const smokeCards = useMemo(
    () =>
      smoke.flatMap(({ position, size, dark }, source) =>
        Array.from({ length: PUFFS_PER_SOURCE }, (_, puff): Card => ({
          position,
          size,
          seed: (seedOf(source) + puff / PUFFS_PER_SOURCE) % 1,
          dark: dark ? 1 : 0,
        }))
      ),
    [smoke]
  )
  return (
    <>
      {smokeCards.length > 0 && <Cards cards={smokeCards} vertexShader={SMOKE_VERTEX} fragmentShader={SMOKE_FRAGMENT} />}
      {flameCards.length > 0 && <Cards cards={flameCards} vertexShader={FLAME_VERTEX} fragmentShader={FLAME_FRAGMENT} />}
    </>
  )
}
