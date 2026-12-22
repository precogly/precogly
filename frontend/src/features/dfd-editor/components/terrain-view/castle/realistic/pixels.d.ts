export type TextureName =
  | 'ground'
  | 'stone'
  | 'cobble'
  | 'planks'
  | 'beam'
  | 'bark'
  | 'paint'
  | 'slate'
  | 'rock'
  | 'plaster'
  | 'metal'
  | 'cloth'
  | 'mail'
  | 'court'

type Pixels = Uint8ClampedArray<ArrayBuffer>

export interface TexturePixels {
  size: number
  map: Pixels
  normalMap: Pixels
  roughnessMap?: Pixels
}

/** Every computed texture by name. Only 'court', the ground of a zone, uses the color. */
export const RECIPES: Record<TextureName, (color: string) => TexturePixels>
