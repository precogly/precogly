import { memo, useEffect, useState } from 'react'
import { Handle, NodeResizer, Position, type Node, type NodeProps } from '@xyflow/react'
import { cn } from '@/lib/utils'
import { InlineEditableLabel } from './InlineEditableLabel'
import type { HumanActorNodeData } from '../../types'
import { useTechnologyInfo } from '../../api/component-library'
import { SvgIcon } from '../SvgIcon'

type HumanActorNodeType = Node<HumanActorNodeData, 'humanActor'>

export const HumanActorNode = memo(function HumanActorNode({
  id,
  data,
  selected,
}: NodeProps<HumanActorNodeType>) {
  const isNewlyInserted = data.isNewlyInserted
  const technologySlug = data.technology || (data as Record<string, unknown>).componentRef as string | undefined
  const { iconSvg: technologyIcon } = useTechnologyInfo(technologySlug)
  const [showLockAnimation, setShowLockAnimation] = useState(false)

  useEffect(() => {
    if (data.lockAnimationKey) {
      setShowLockAnimation(true)
      const timer = setTimeout(() => setShowLockAnimation(false), 500)
      return () => clearTimeout(timer)
    }
  }, [data.lockAnimationKey])

  return (
    <>
      <NodeResizer
        minWidth={80}
        minHeight={80}
        isVisible={selected}
        lineClassName="!border-solid"
        handleClassName="!w-2 !h-2 !rounded-sm"
        lineStyle={{ borderColor: '#22c55e' }}
        handleStyle={{ backgroundColor: '#22c55e', borderColor: '#22c55e' }}
      />
      {/* Top */}
      <Handle id="top-target" type="target" position={Position.Top} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      <Handle id="top-source" type="source" position={Position.Top} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      {/* Right */}
      <Handle id="right-target" type="target" position={Position.Right} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      <Handle id="right-source" type="source" position={Position.Right} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      {/* Bottom */}
      <Handle id="bottom-target" type="target" position={Position.Bottom} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      <Handle id="bottom-source" type="source" position={Position.Bottom} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      {/* Left */}
      <Handle id="left-target" type="target" position={Position.Left} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />
      <Handle id="left-source" type="source" position={Position.Left} className="!bg-green-500 !w-2 !h-2 !min-w-0 !min-h-0" />

      <div
        className={cn(
          'flex flex-col items-center transition-all',
          technologyIcon
            ? cn('p-1', selected && 'shadow-lg')
            : cn(
                'p-3 rounded-lg bg-green-50 diagram-dark:bg-green-950 border-2 min-w-[80px]',
                selected ? 'border-green-500 shadow-md' : 'border-green-200 diagram-dark:border-green-700'
              ),
          isNewlyInserted && 'ring-2 ring-green-400 ring-offset-2 diagram-dark:ring-green-700',
          showLockAnimation && 'animate-lock-pulse ring-2 ring-orange-400 ring-offset-2 diagram-dark:ring-orange-700'
        )}
      >
        {technologyIcon ? (
          <>
            <SvgIcon svg={technologyIcon} className="h-10 w-10" />
            <InlineEditableLabel
              nodeId={id}
              label={data.label}
              isEditing={data.isInlineEditing}
              className="font-medium text-xs text-gray-900 diagram-dark:text-foreground text-center break-words max-w-[80px] mt-1"
              inputClassName="max-w-[80px] text-xs text-gray-900 diagram-dark:text-foreground text-center"
            />
          </>
        ) : (
          <>
            {/* Stick figure */}
            <div className="flex flex-col items-center mb-2">
              <div className="w-5 h-5 rounded-full border-2 border-green-600 bg-green-100 diagram-dark:border-green-400 diagram-dark:bg-green-900" />
              <div className="w-0.5 h-4 bg-green-600 diagram-dark:bg-green-400" />
              <div className="relative -mt-3">
                <div className="absolute w-6 h-0.5 bg-green-600 diagram-dark:bg-green-400 -left-3" />
              </div>
              <div className="flex mt-1">
                <div className="w-0.5 h-4 bg-green-600 diagram-dark:bg-green-400 rotate-[20deg] origin-top" />
                <div className="w-0.5 h-4 bg-green-600 diagram-dark:bg-green-400 -rotate-[20deg] origin-top -ml-0.5" />
              </div>
            </div>
            <InlineEditableLabel
              nodeId={id}
              label={data.label}
              isEditing={data.isInlineEditing}
              className="font-medium text-sm text-green-900 diagram-dark:text-green-100 text-center"
              inputClassName="text-sm text-green-900 diagram-dark:text-green-100 text-center w-full"
            />
          </>
        )}
      </div>
    </>
  )
})
