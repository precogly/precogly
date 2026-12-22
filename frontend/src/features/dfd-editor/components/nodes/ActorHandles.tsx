import { Handle, Position } from '@xyflow/react'
import { cn } from '@/lib/utils'

const positions = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const handleTypes = ['target', 'source'] as const

export function ActorHandles({ className, borderless }: { className: string; borderless: boolean }) {
  // React Flow centers each dot on the inset. Offset by its radius and
  // the frame border so the dot sits outside without leaving a hover gap.
  const offset = borderless ? -4 : -6

  return positions.flatMap((position) =>
    handleTypes.map((type) => (
      <Handle
        key={`${position}-${type}`}
        id={`${position}-${type}`}
        type={type}
        position={position}
        className={cn('size-2! min-h-0! min-w-0!', className)}
        style={{ [position]: offset }}
      />
    ))
  )
}
