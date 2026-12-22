import { Suspense, useMemo, useState, type ComponentProps } from 'react'
import type { TerrainThreat } from '../TerrainExplorer'
import { LazyCastleView } from '../lazy'
import { CastleLoading } from './CastleLoading'
import { CASTLE_STEPS, type CastleProgress } from './castle-progress'
import { summarizeFires } from './fire-level'

interface CastleStageProps extends Omit<ComponentProps<typeof LazyCastleView>, 'onProgress' | 'fires'> {
  threats: TerrainThreat[]
}

/** The castle view behind its loading screen, which also covers the wait for the view's own code. */
export default function CastleStage({ threats, ...props }: CastleStageProps) {
  const [progress, setProgress] = useState<CastleProgress>({ done: 0, step: CASTLE_STEPS.open })
  const fires = useMemo(() => summarizeFires(threats), [threats])
  return (
    <>
      {/* The view's labels are stacked by depth; keep them under the loading screen and the legend. */}
      <div className="isolate h-full">
        <Suspense fallback={null}>
          <LazyCastleView {...props} fires={fires} onProgress={setProgress} />
        </Suspense>
      </div>
      <CastleLoading progress={progress} />
    </>
  )
}
