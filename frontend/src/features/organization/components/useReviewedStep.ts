import { useEffect, useRef } from 'react'
import { useUpdateSetupChecklist } from '@/features/organization/api/organizations'
import type { SetupStep } from '@/features/organization/types/organization'
import { useWorkspace } from '@/contexts/WorkspaceContext'

/** Ticks checklist steps that are done once an Admin has looked at their page. */
export function useReviewedStep(...steps: SetupStep[]) {
  const { isAdmin } = useWorkspace()
  const { mutate } = useUpdateSetupChecklist()
  const marked = useRef(false)
  const stepList = steps.join(' ')

  useEffect(() => {
    if (!isAdmin || marked.current) return
    marked.current = true
    for (const step of stepList.split(' ')) mutate({ reviewed: step as SetupStep })
  }, [isAdmin, mutate, stepList])
}
