import { useEffect, useState } from 'react'
import type { CastleLayout } from './castle-layout'
import type { CastleProgress } from './castle-progress'
import { loadCastle } from './load-castle'

/** Loads what the castle scene needs. True once the scene can be shown. */
export function useCastleLoading(layout: CastleLayout, onProgress: (progress: CastleProgress) => void): boolean {
  // Edits made while loading do not start it over: the scene builds what is missing.
  const [first] = useState(layout)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const stop = new AbortController()
    loadCastle(first, onProgress, stop.signal)
      // Not fatal: the scene builds whatever is missing itself.
      .catch((error: unknown) => console.error('Could not prepare the castle view', error))
      .finally(() => {
        if (!stop.signal.aborted) setLoaded(true)
      })
    return () => stop.abort()
  }, [first, onProgress])

  return loaded
}
