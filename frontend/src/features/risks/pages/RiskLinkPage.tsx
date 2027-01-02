import { Navigate, useParams } from 'react-router-dom'
import { NotFoundNotice } from '@/components/shared/NotFoundNotice'
import { ListState } from '@/features/organization/components/ListState'
import { ApiError } from '@/lib/api'
import { useRisk } from '../api/risks'
import { riskPath } from '../lib/views'

/** /risks/31 sends the person to the risk on its item's tab. */
export function RiskLinkPage() {
  const { riskId = '' } = useParams()
  const id = /^\d+$/.test(riskId) ? Number(riskId) : undefined
  const { data: risk, error } = useRisk(id)

  if (!id || (error instanceof ApiError && error.status === 404)) return <NotFoundNotice />
  if (!risk) return <ListState error={error} />
  return <Navigate to={riskPath(risk.portfolioItem, risk.id)} replace />
}
