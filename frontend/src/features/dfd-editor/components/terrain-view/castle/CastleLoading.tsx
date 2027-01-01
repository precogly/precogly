import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { CastleProgress } from './castle-progress'

const FADE_MS = 500

/** A part of the drawing that rises into place once loading has come far enough. */
function Piece({ from, done, children }: { from: number; done: number; children: ReactNode }) {
  const built = done >= from
  return (
    <g
      className="transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none"
      style={{ opacity: built ? 1 : 0, transform: built ? 'none' : 'translateY(14px)' }}
    >
      {children}
    </g>
  )
}

function Battlements({ x, y, width }: { x: number; y: number; width: number }) {
  const count = Math.round(width / 12)
  const step = width / count
  return Array.from({ length: count }, (_, index) => (
    <rect key={index} x={x + index * step + step * 0.15} y={y - 6} width={step * 0.7} height={7} fill="#c9b68f" />
  ))
}

function Tower({ x, top, roof }: { x: number; top: number; roof: string }) {
  return (
    <>
      <rect x={x - 17} y={top} width={34} height={164 - top} fill="#c9b68f" />
      <rect x={x + 5} y={top} width={12} height={164 - top} fill="#ab9870" />
      <rect x={x - 3} y={top + 22} width={6} height={15} rx={3} fill="#4b3d2a" />
      <path d={`M${x - 22} ${top} L${x} ${top - 34} L${x + 22} ${top} Z`} fill={roof} />
    </>
  )
}

function Flag({ x, y }: { x: number; y: number }) {
  return (
    <>
      <path d={`M${x} ${y} V${y - 20}`} stroke="#5b4526" strokeWidth={2} />
      <path d={`M${x + 1} ${y - 20} L${x + 19} ${y - 15} L${x + 1} ${y - 9} Z`} fill="#e0482e" />
    </>
  )
}

/**
 * Covers the castle view while it loads: a small castle goes up as far as the
 * work really is. Quick loads never show it, because it waits a moment first.
 */
export function CastleLoading({ progress: { done, step } }: { progress: CastleProgress }) {
  const { t } = useTranslation('dfd-editor')
  const finished = done >= 1
  const [gone, setGone] = useState(false)

  useEffect(() => {
    if (!finished) return
    const timer = setTimeout(() => setGone(true), FADE_MS)
    return () => clearTimeout(timer)
  }, [finished])

  if (gone) return null
  const percent = Math.round(done * 100)
  return (
    <div
      className={cn(
        'absolute inset-0 z-[5] transition-opacity duration-500 motion-reduce:transition-none',
        finished && 'pointer-events-none opacity-0'
      )}
      data-testid="castle-loading"
    >
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-gradient-to-b from-[#a9d5f2] via-[#dff0f7] to-[#8cc152] px-6 text-[#33291a] opacity-0 [animation:castle-loading-in_200ms_ease-out_250ms_forwards]">
        <svg viewBox="0 0 320 190" className="w-full max-w-sm" aria-hidden="true">
          <circle cx={268} cy={34} r={16} fill="#ffd95e" />
          <ellipse cx={160} cy={172} rx={156} ry={17} fill="#6fa83a" />
          <Piece from={0.5} done={done}>
            <rect x={122} y={62} width={76} height={100} fill="#bba67d" />
            <Battlements x={122} y={62} width={76} />
            <rect x={140} y={80} width={8} height={16} rx={4} fill="#4b3d2a" />
            <rect x={172} y={80} width={8} height={16} rx={4} fill="#4b3d2a" />
          </Piece>
          <Piece from={0.12} done={done}>
            <rect x={62} y={116} width={72} height={50} fill="#d6c49d" />
            <Battlements x={62} y={116} width={72} />
          </Piece>
          <Piece from={0.24} done={done}>
            <rect x={186} y={116} width={72} height={50} fill="#d6c49d" />
            <Battlements x={186} y={116} width={72} />
          </Piece>
          <Piece from={0.36} done={done}>
            <rect x={130} y={104} width={60} height={62} fill="#c9b68f" />
            <Battlements x={130} y={104} width={60} />
            <path d="M144 166 V138 A16 16 0 0 1 176 138 V166 Z" fill="#4b3d2a" />
          </Piece>
          <Piece from={0.62} done={done}>
            <Tower x={62} top={90} roof="#3f74c4" />
          </Piece>
          <Piece from={0.74} done={done}>
            <Tower x={258} top={90} roof="#3f74c4" />
          </Piece>
          <Piece from={0.86} done={done}>
            <Flag x={62} y={57} />
            <Flag x={258} y={57} />
            <Flag x={160} y={62} />
          </Piece>
        </svg>
        <div className="w-full max-w-xs">
          <div className="mb-1.5 flex justify-between text-sm font-medium">
            <span role="status">{`${step}…`}</span>
            <span className="tabular-nums" aria-hidden="true">
              {percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={t('castleLoading.loadingTheCastleView')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2.5 overflow-hidden rounded-full bg-white/70"
          >
            <div
              className="h-full origin-left rounded-full bg-[#c4632b] transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${done})` }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
