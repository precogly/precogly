/** Computes textures away from the page, so it stays responsive meanwhile. */
import { RECIPES, type TextureName } from './pixels.js'

self.onmessage = ({ data }: MessageEvent<{ name: TextureName; color: string }>) => {
  const pixels = RECIPES[data.name](data.color)
  const maps = [pixels.map, pixels.normalMap, pixels.roughnessMap]
  self.postMessage(pixels, { transfer: maps.flatMap((map) => (map ? [map.buffer] : [])) })
}
