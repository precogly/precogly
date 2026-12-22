import { useStore } from '@xyflow/react'
import { AlertTriangle } from 'lucide-react'
import { AUTHENTICATION_TYPES, AUTHORIZATION_TYPES, BOUNDARY_TYPES } from '@/types/domain'
import { isAuthenticated, requiresAuthorization } from '@/lib/authentication'
import type { TrustBoundaryEdgeData } from '../../types'
import { getBoundaryType } from '../../lib/canvas-defaults'
import { getCrossedBoundaries } from '../../lib/flow-boundary-crossings'

const names = (list: { value: string; label: string }[], values: readonly string[] = []) =>
  values.map((value) => list.find((entry) => entry.value === value)?.label ?? value).join(', ')

function requirements(data: TrustBoundaryEdgeData | undefined): string[] {
  const lines: string[] = []
  if (isAuthenticated(data?.authenticationMethods)) {
    lines.push(`Authentication: ${names(AUTHENTICATION_TYPES, data?.authenticationMethods)}`)
  }
  if (requiresAuthorization(data?.accessControlMethods)) {
    lines.push(`Authorization: ${names(AUTHORIZATION_TYPES, data?.accessControlMethods)}`)
  }
  if (data?.dataValidation) lines.push('Data validation')
  if (data?.logging) lines.push('Logging')
  if (data?.monitoring) lines.push('Monitoring')
  if (data?.rateLimit) lines.push(`Rate limit: ${data.rateLimit}`)
  return lines
}

/** The boundaries the flow crosses, derived from the zones its ends sit in (#105). */
export function FlowBoundaryCrossings({ flowId }: { flowId: string }) {
  const flowAuthentication = useStore(
    (state) => state.edgeLookup.get(flowId)?.data?.authentication as string[] | undefined,
  )
  const boundaries = useStore(
    (state) => {
      const flow = state.edgeLookup.get(flowId)
      return flow ? getCrossedBoundaries(flow, state.edges, state.nodeLookup) : []
    },
    (previous, next) => previous.length === next.length &&
      previous.every((edge, index) => edge === next[index]),
  )

  return (
    <section className="space-y-1" aria-label="Trust boundary crossings">
      <h3 className="text-sm font-medium">Trust boundary crossings</h3>
      {boundaries.length > 0 ? (
        <ul className="space-y-2 text-sm">
          {boundaries.map(({ id, data }) => {
            const missingAuthentication =
              isAuthenticated(data?.authenticationMethods) && !isAuthenticated(flowAuthentication)
            return (
              <li key={id} className="break-words">
                <span className="font-medium">
                  {data?.label || BOUNDARY_TYPES.find(({ value }) => value === getBoundaryType(data))?.label || 'Boundary'}
                </span>
                {requirements(data).map((line) => (
                  <div key={line} className="text-xs text-muted-foreground">{line}</div>
                ))}
                {missingAuthentication && (
                  <div className="mt-1 flex items-start gap-1 text-xs text-amber-600 dark:text-amber-500">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    Requires authentication, but this flow has none recorded.
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No trust boundaries crossed.</p>
      )}
    </section>
  )
}
