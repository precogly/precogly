import { Navigate, useParams } from 'react-router-dom'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { ListState } from '@/features/organization/components/ListState'
import { ApiError } from '@/lib/api'
import { useRequirement } from '../api/requirements'

/** /items/12/requirements/905 opens the row in the item's Verifications tab. */
export function RequirementLinkPage() {
  const params = useParams()
  const itemId = Number(params.itemId)
  const requirementId = Number(params.requirementId)
  const isLink = itemId > 0 && requirementId > 0
  const { data, error } = useRequirement(isLink ? requirementId : undefined, itemId)

  if (data) {
    return (
      <Navigate to={`/portfolio/${itemId}/verifications/requirements/${data.id}`} replace />
    )
  }
  if (!isLink || (error instanceof ApiError && error.status === 404)) return <NotFoundNotice />
  return <ListState error={error} />
}
