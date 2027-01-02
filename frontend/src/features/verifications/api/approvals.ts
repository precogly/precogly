/** Change requests and opt-outs. backend/apps/controls/views.py */

import i18n from '@/i18n'
import { skipToken, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useVerificationMutation } from './controls'
import type { ChangeRequest, DecideInput, OptOut } from '../types/control'

export const approvalKeys = {
  all: ['approvals'] as const,
  changes: (itemId: number, includeChildren: boolean) =>
    ['approvals', 'changes', itemId, includeChildren] as const,
  optOuts: (itemId: number, includeChildren: boolean) =>
    ['approvals', 'opt-outs', itemId, includeChildren] as const,
}

export type DecisionKind = 'change-requests' | 'opt-outs'

/** Says whether a change happened or now waits for a second person (202). */
export function announceChange(response: unknown, done: string) {
  const waiting = (response as { waitingForApproval?: ChangeRequest } | undefined)
    ?.waitingForApproval
  if (waiting) toast.info(i18n.t('verifications:approvals.waitingForApprovalNothingChanges'))
  else toast.success(done)
}

function listQuery(itemId: number, includeChildren: boolean) {
  return `?portfolio_item=${itemId}${includeChildren ? '&include_children=true' : ''}`
}

export function useWaitingChanges(itemId: number, includeChildren: boolean) {
  return useQuery({
    queryKey: approvalKeys.changes(itemId, includeChildren),
    queryFn: () =>
      api.get<ChangeRequest[]>(
        `/change-requests/${listQuery(itemId, includeChildren)}&state=proposed`
      ),
  })
}

/** Every state: one in effect can be ended. */
export function useOptOuts(itemId: number | undefined, includeChildren = false) {
  return useQuery({
    queryKey: approvalKeys.optOuts(itemId ?? 0, includeChildren),
    queryFn: itemId
      ? () => api.get<OptOut[]>(`/opt-outs/${listQuery(itemId, includeChildren)}`)
      : skipToken,
  })
}

export function useDecide(kind: DecisionKind) {
  return useVerificationMutation(({ id, ...decision }: DecideInput) =>
    api.post<ChangeRequest | OptOut>(`/${kind}/${id}/decide/`, decision)
  )
}

/** Takes back what you asked for, before anyone decided. */
export function useWithdraw(kind: DecisionKind) {
  return useVerificationMutation((id: number) => api.delete<void>(`/${kind}/${id}/`))
}

export function useRequestOptOut() {
  return useVerificationMutation(
    (input: { portfolioItem: number; reason: string; control?: number; requirement?: number }) =>
      api.post<OptOut>('/opt-outs/', input)
  )
}

/** Opting back in needs no approval. */
export function useEndOptOut() {
  return useVerificationMutation((id: number) => api.post<OptOut>(`/opt-outs/${id}/end/`))
}
