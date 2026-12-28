import { useEffect, useRef } from 'react'
import { useUpdateNodeInternals } from '@xyflow/react'

// React Flow observes the outer node, so refresh anchors when its inner frame changes.
export function useMeasuredHandleBounds(nodeId: string) {
  const ref = useRef<HTMLDivElement>(null)
  const updateNodeInternals = useUpdateNodeInternals()

  useEffect(() => {
    const frame = ref.current
    if (!frame) return

    const observer = new ResizeObserver(() => updateNodeInternals(nodeId))
    observer.observe(frame, { box: 'border-box' })
    return () => observer.disconnect()
  }, [nodeId, updateNodeInternals])

  return ref
}
