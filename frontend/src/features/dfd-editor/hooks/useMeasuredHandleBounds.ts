import { useEffect, useRef } from 'react'
import { useUpdateNodeInternals } from '@xyflow/react'

/** Refresh edge anchors when the visible node changes inside a fixed-size canvas node. */
export function useMeasuredHandleBounds(nodeId: string) {
  const ref = useRef<HTMLDivElement>(null)
  const updateNodeInternals = useUpdateNodeInternals()

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const observer = new ResizeObserver(() => updateNodeInternals(nodeId))
    observer.observe(element, { box: 'border-box' })
    return () => observer.disconnect()
  }, [nodeId, updateNodeInternals])

  return ref
}
