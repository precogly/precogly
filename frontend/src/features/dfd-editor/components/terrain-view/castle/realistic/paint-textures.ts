import i18n from '@/i18n'
import { givePixels, needsPixels } from './kit.js'
import { RECIPES, type TextureName, type TexturePixels } from './pixels.js'

const MAX_WORKERS = 4

export interface TextureJob {
  name: TextureName
  color: string
}

/** The textures a scene with these zone colors still needs, the slowest first. */
export function missingTextures(zoneColors: string[]): TextureJob[] {
  const names = (Object.keys(RECIPES) as TextureName[]).filter((name) => name !== 'court')
  return [
    ...names.map((name) => ({ name, color: '' })),
    ...[...new Set(zoneColors)].map((color): TextureJob => ({ name: 'court', color })),
  ].filter(({ name, color }) => needsPixels(name, color))
}

function paintIn(worker: Worker, job: TextureJob): Promise<TexturePixels> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<TexturePixels>) => resolve(data)
    worker.onerror = () => reject(new Error(i18n.t('dfd-editor:paintTextures.theTextureWorkerFailed')))
    worker.postMessage(job)
  })
}

/** Paints textures in a few workers at once, and calls `onPainted` after each. */
export async function paintTextures(jobs: TextureJob[], onPainted: () => void, signal: AbortSignal): Promise<void> {
  const queue = [...jobs]
  const lanes = Math.min(MAX_WORKERS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1), jobs.length)

  const lane = async () => {
    const worker = new Worker(new URL('./paint-worker.ts', import.meta.url), { type: 'module' })
    // A stopped worker never answers, so this lane simply ends there.
    signal.addEventListener('abort', () => worker.terminate(), { once: true })
    let usable = true
    for (let job = queue.shift(); job && !signal.aborted; job = queue.shift()) {
      const pixels: TexturePixels | null = usable ? await paintIn(worker, job).catch(() => null) : null
      if (signal.aborted) return
      if (!pixels) usable = false
      givePixels(job.name, job.color, pixels ?? RECIPES[job.name](job.color))
      onPainted()
    }
    worker.terminate()
  }
  await Promise.all(Array.from({ length: lanes }, lane))
}
