import { Navigate, useParams } from 'react-router-dom'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { ListState } from '@/features/organization/components/ListState'
import { ApiError } from '@/lib/api'
import { usePlan } from '../api/plans'

/** /plans/8 opens the plan in its item's Verifications tab. */
export function PlanLinkPage() {
  const planId = Number(useParams().planId)
  const { data, error } = usePlan(planId > 0 ? planId : undefined)

  if (data) {
    return <Navigate to={`/portfolio/${data.portfolioItem}/verifications/plans/${data.id}`} replace />
  }
  if (!(planId > 0) || (error instanceof ApiError && error.status === 404)) {
    return <NotFoundNotice />
  }
  return <ListState error={error} />
}
