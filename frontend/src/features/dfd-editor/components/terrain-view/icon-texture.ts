import i18n from '@/i18n'
import * as THREE from 'three'

/** Pixel size of the square an icon is drawn into. */
const SIZE = 128
const PADDING = 18

/**
 * The URL an icon's SVG is loaded from. Loading SVG through an image element,
 * as the 2D nodes do, means any script inside a library pack's SVG never runs.
 */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

// One texture per distinct icon, shared by every component that uses it.
const cache = new Map<string, Promise<THREE.Texture>>()

/**
 * Rasterizes an icon onto a white rounded tile, so dark and light icons both
 * read against the terrain, and returns it as a texture for a sprite.
 */
export function loadIconTexture(svg: string): Promise<THREE.Texture> {
  const cached = cache.get(svg)
  if (cached) return cached

  const promise = (async () => {
    const image = new Image()
    image.src = svgDataUrl(svg)
    await image.decode()

    const canvas = document.createElement('canvas')
    canvas.width = SIZE
    canvas.height = SIZE
    const context = canvas.getContext('2d')
    if (!context) throw new Error(i18n.t('dfd-editor:iconTexture.canvasNotAvailable'))

    context.fillStyle = 'rgba(255, 255, 255, 0.95)'
    context.strokeStyle = 'rgba(100, 116, 139, 0.6)'
    context.lineWidth = 4
    context.beginPath()
    context.roundRect(2, 2, SIZE - 4, SIZE - 4, 24)
    context.fill()
    context.stroke()

    // Fit the icon inside the padding, keeping its aspect ratio. An SVG with
    // no width or height reports zero, which is treated as square.
    const box = SIZE - PADDING * 2
    const ratio = image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1
    const width = ratio >= 1 ? box : box * ratio
    const height = ratio >= 1 ? box / ratio : box
    context.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height)

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  })()

  cache.set(svg, promise)
  return promise
}
