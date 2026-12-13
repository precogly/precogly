import { Handle, Position } from '@xyflow/react'
import { cn } from '@/lib/utils'

const sides = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const types = ['target', 'source'] as const

export function NodeConnectionHandles({ className, offset }: { className: string; offset: number }) {
  return sides.flatMap((side) =>
    types.map((type) => (
      <Handle
        key={`${side}-${type}`}
        id={`${side}-${type}`}
        type={type}
        position={side}
        className={cn('z-10 size-2.5! min-h-0! min-w-0!', className)}
        style={{ [side]: offset }}
      />
    ))
  )
}
