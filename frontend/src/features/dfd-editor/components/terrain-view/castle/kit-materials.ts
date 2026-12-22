/**
 * Materials of the castle view. Every texture is painted in code, so the view
 * needs no image or model downloads and no third-party art.
 */
import * as THREE from 'three'
import { realisticMaterials } from './realistic/materials'
import { CASTLE_STYLE } from './style'

/** A small seeded random generator, so the town looks the same on every visit. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function paint(size: number, draw: (context: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) draw(context, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function mix(a: string, b: string, amount: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), amount).getHexString()}`
}

interface SpotOptions {
  colors: string[]
  count: number
  min: number
  max: number
  seed: number
  /** Fade out toward the edge. */
  soft?: boolean
}

/** Scatters round spots that wrap around the edges, so the texture tiles. */
function spots(context: CanvasRenderingContext2D, size: number, { colors, count, min, max, seed, soft = false }: SpotOptions) {
  const random = seededRandom(seed)
  for (let i = 0; i < count; i++) {
    const color = colors[Math.floor(random() * colors.length)]
    const x = random() * size
    const y = random() * size
    const radius = min + random() * (max - min)
    context.globalAlpha = 0.3 + random() * 0.5
    for (const cx of [x - size, x, x + size]) {
      for (const cy of [y - size, y, y + size]) {
        if (cx + radius < 0 || cx - radius > size || cy + radius < 0 || cy - radius > size) continue
        if (soft) {
          const fade = context.createRadialGradient(cx, cy, 0, cx, cy, radius)
          fade.addColorStop(0, color)
          fade.addColorStop(1, `${color}00`)
          context.fillStyle = fade
        } else {
          context.fillStyle = color
        }
        context.beginPath()
        context.arc(cx, cy, radius, 0, Math.PI * 2)
        context.fill()
      }
    }
  }
  context.globalAlpha = 1
}

function grassTexture() {
  return paint(1024, (context, size) => {
    context.fillStyle = '#6fb536'
    context.fillRect(0, 0, size, size)
    spots(context, size, { colors: ['#7cc43e', '#65aa31', '#84cb47', '#60a02d'], count: 70, min: 60, max: 170, seed: 1, soft: true })
    spots(context, size, { colors: ['#8ed24f', '#559427', '#79be3b'], count: 2600, min: 1.5, max: 5, seed: 2 })
  })
}

/** Trodden earth with grass in the zone's color. */
function courtTexture(color: string) {
  const earth = '#c9ab7c'
  const bare = [mix(earth, color, 0.1), mix(earth, color, 0.2)]
  const grown = [mix(earth, color, 0.85), mix(earth, color, 0.7)]
  const specks = [mix(earth, color, 0.85), mix('#8f7550', color, 0.3), mix('#f0dcb4', color, 0.15)]
  return paint(512, (context, size) => {
    context.fillStyle = mix(earth, color, 0.5)
    context.fillRect(0, 0, size, size)
    spots(context, size, { colors: bare, count: 22, min: 30, max: 90, seed: 3, soft: true })
    spots(context, size, { colors: grown, count: 30, min: 30, max: 90, seed: 13, soft: true })
    spots(context, size, { colors: specks, count: 700, min: 1, max: 3.5, seed: 4 })
  })
}

function stoneTexture() {
  return paint(1024, (context, size) => {
    const random = seededRandom(5)
    const rows = 6
    const columns = 4
    const height = size / rows
    const width = size / columns
    context.fillStyle = '#857a69'
    context.fillRect(0, 0, size, size)
    for (let row = 0; row < rows; row++) {
      for (let column = -1; column <= columns; column++) {
        const tone = seededRandom(((column + columns) % columns) * 31 + row * 7 + 9)()
        const x = column * width + (row % 2 ? width / 2 : 0)
        const y = row * height
        context.fillStyle = `hsl(${35 + tone * 7} ${27 + tone * 9}% ${66 + tone * 13}%)`
        context.beginPath()
        context.roundRect(x + 5, y + 5, width - 10, height - 10, 16)
        context.fill()
        context.fillStyle = 'rgba(255, 250, 235, 0.35)'
        context.fillRect(x + 14, y + 10, width - 28, 12)
        context.fillStyle = 'rgba(70, 55, 40, 0.16)'
        context.fillRect(x + 12, y + height - 24, width - 24, 14)
      }
    }
    for (let i = 0; i < 900; i++) {
      context.fillStyle = random() > 0.5 ? 'rgba(255, 255, 255, 0.12)' : 'rgba(60, 45, 30, 0.12)'
      context.beginPath()
      context.arc(random() * size, random() * size, 1 + random() * 5, 0, Math.PI * 2)
      context.fill()
    }
  })
}

function cobbleTexture() {
  return paint(512, (context, size) => {
    const count = 8
    const cell = size / count
    context.fillStyle = '#9a8a6c'
    context.fillRect(0, 0, size, size)
    for (let row = 0; row < count; row++) {
      for (let column = 0; column < count; column++) {
        const random = seededRandom(column * 57 + row * 113 + 3)
        const x = (column + 0.5 + (row % 2) * 0.5 + (random() - 0.5) * 0.2) * cell
        const y = (row + 0.5) * cell
        const angle = (random() - 0.5) * 0.3
        context.fillStyle = `hsl(40 ${16 + random() * 10}% ${70 + random() * 14}%)`
        for (const dx of [-size, 0]) {
          context.save()
          context.translate(x + dx, y)
          context.rotate(angle)
          context.beginPath()
          context.roundRect(-cell * 0.44, -cell * 0.42, cell * 0.88, cell * 0.84, cell * 0.25)
          context.fill()
          context.restore()
        }
      }
    }
  })
}

function plankTexture() {
  return paint(512, (context, size) => {
    const random = seededRandom(8)
    const width = size / 6
    for (let board = 0; board < 6; board++) {
      context.fillStyle = `hsl(${27 + random() * 6} 45% ${42 + random() * 12}%)`
      context.fillRect(board * width, 0, width, size)
      context.fillStyle = 'rgba(50, 25, 10, 0.55)'
      context.fillRect(board * width, 0, 5, size)
      context.fillStyle = 'rgba(60, 30, 10, 0.2)'
      for (let line = 0; line < 5; line++) {
        context.fillRect(board * width + 10 + random() * 60, random() * size, 3, 60 + random() * 160)
      }
    }
  })
}

function roofTileTexture() {
  return paint(512, (context, size) => {
    const count = 6
    const cell = size / count
    context.fillStyle = '#8d8d8d'
    context.fillRect(0, 0, size, size)
    for (let row = 0; row <= count; row++) {
      for (let column = -1; column <= count; column++) {
        const tone = seededRandom(((column + count) % count) * 17 + (row % count) * 5 + 2)()
        const x = (column + (row % 2) * 0.5) * cell
        const y = size - row * cell
        context.fillStyle = `hsl(0 0% ${78 + tone * 20}%)`
        context.beginPath()
        context.roundRect(x + 3, y - cell * 0.95, cell - 6, cell * 1.05, 18)
        context.fill()
        context.fillStyle = 'rgba(0, 0, 0, 0.14)'
        context.fillRect(x + 8, y - 8, cell - 16, 6)
      }
    }
  })
}

/** Lies just above the ground without flickering into it. */
function layer(level: number) {
  return { polygonOffset: true, polygonOffsetFactor: -2 * level, polygonOffsetUnits: -2 * level }
}

function perColor<T>(create: (color: string) => T): (color: string) => T {
  const made = new Map<string, T>()
  return (color) => {
    let entry = made.get(color)
    if (!entry) {
      entry = create(color)
      made.set(color, entry)
    }
    return entry
  }
}

function matte(options: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial({ roughness: 0.92, ...options })
}

function createMaterials() {
  const tiles = roofTileTexture()
  return {
    grass: matte({ map: grassTexture() }),
    grassBlades: matte({ color: '#4f9a26' }),
    stone: matte({ map: stoneTexture() }),
    stoneTrim: matte({ color: '#a89878' }),
    roadBed: matte({ color: '#a08355', side: THREE.DoubleSide, ...layer(1) }),
    cobble: matte({ map: cobbleTexture(), side: THREE.DoubleSide, ...layer(2) }),
    scorch: matte({ color: '#241a12', transparent: true, opacity: 0.7, ...layer(4) }),
    wood: matte({ map: plankTexture() }),
    beam: matte({ color: '#7a4a22' }),
    beamDark: matte({ color: '#54321a' }),
    plaster: matte({ color: '#f0dfb8' }),
    dark: matte({ color: '#1d1611' }),
    iron: matte({ color: '#5b6470', metalness: 0.45, roughness: 0.5 }),
    steel: matte({ color: '#c3ccd6', metalness: 0.35, roughness: 0.42 }),
    brass: matte({ color: '#d99a2b', metalness: 0.35, roughness: 0.42 }),
    copper: matte({ color: '#c8693a', metalness: 0.35, roughness: 0.45 }),
    gold: matte({ color: '#ffc21a', metalness: 0.25, roughness: 0.35, emissive: '#a86400', emissiveIntensity: 0.35, flatShading: true }),
    rock: matte({ color: '#a3917a', flatShading: true }),
    rockDark: matte({ color: '#87755f', flatShading: true }),
    pine: matte({ color: '#3f8a2a', flatShading: true }),
    leaves: matte({ color: '#57a334', flatShading: true }),
    trunk: matte({ color: '#6b4423' }),
    lamp: new THREE.MeshBasicMaterial({ color: '#ffe3a3' }),
    roof: perColor((color) => matte({ map: tiles, color })),
    cloth: perColor((color) => matte({ color, side: THREE.DoubleSide })),
    court: perColor((color) => matte({ map: courtTexture(color) })),
    courtBlades: perColor((color) => matte({ color: mix(color, '#2c3a2c', 0.25) })),
    roadLine: perColor((color): THREE.Material => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...layer(3) })),
  }
}

type CastleMaterials = ReturnType<typeof createMaterials>

let materials: CastleMaterials | null = null

/** The materials, painted the first time the castle view opens and then reused. */
export function castleMaterials(): CastleMaterials {
  materials ??= { ...createMaterials(), ...(CASTLE_STYLE === 'realistic' ? realisticMaterials() : {}) }
  return materials
}
