/** Controls. backend/apps/controls/views.py */

import { skipToken, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api, fetchAllPages, getPage } from '@/lib/api'
import type {
  Control,
  ControlInput,
  CreateControlInput,
  CreatedControl,
  LibraryCountermeasure,
  MaybeWaiting,
} from '../types/control'
import type { ControlStatus } from '@/types/verification'
import { statusWhenKept } from '../components/controls/control-status'

export const controlKeys = {
  all: ['controls'] as const,
  list: (itemId: number, includeChildren: boolean) =>
    ['controls', 'list', itemId, includeChildren] as const,
  detail: (id: number, itemId?: number) => ['controls', id, itemId] as const,
  byNumber: (number: number) => ['controls', 'number', number] as const,
  library: (search: string) => ['countermeasure-library', 'search', search] as const,
}

/** Everything a change to a control, evidence, approval or opt-out can move. */
const AFFECTED = new Set([
  'controls',
  'requirements',
  'evidence',
  'plans',
  'activity',
  'approvals',
  'risks',
  'threat-models',
  'portfolio-items',
])

export function invalidateVerificationData(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: (query) => AFFECTED.has(String(query.queryKey[0])),
  })
}

export function useVerificationMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => invalidateVerificationData(queryClient) })
}

/** The item's own and inherited controls, and with `includeChildren` those below. */
export function useControls(itemId: number, includeChildren: boolean) {
  return useQuery({
    queryKey: controlKeys.list(itemId, includeChildren),
    queryFn: () =>
      fetchAllPages<Control>(
        `/controls/?portfolio_item=${itemId}${includeChildren ? '&include_children=true' : ''}`
      ),
  })
}

/** With `itemId`, the control as that item sees it (`optedOutHere`). */
export function useControl(id: number | undefined, itemId?: number) {
  return useQuery({
    queryKey: controlKeys.detail(id ?? 0, itemId),
    queryFn: id
      ? () => api.get<Control>(`/controls/${id}/${itemId ? `?portfolio_item=${itemId}` : ''}`)
      : skipToken,
    retry: false,
  })
}

export function useControlByNumber(number: number | undefined) {
  return useQuery({
    queryKey: controlKeys.byNumber(number ?? 0),
    queryFn: number
      ? async () => (await getPage<Control>(`/controls/?number=${number}`)).results[0] ?? null
      : skipToken,
  })
}

export function useCountermeasureSearch(search: string, enabled: boolean) {
  return useQuery({
    queryKey: controlKeys.library(search),
    queryFn: enabled
      ? async () =>
          (
            await getPage<LibraryCountermeasure>(
              `/countermeasure-library/?search=${encodeURIComponent(search)}`
            )
          ).results
      : skipToken,
  })
}

export function useCreateControl() {
  return useVerificationMutation((input: CreateControlInput) =>
    api.post<CreatedControl>('/controls/', input)
  )
}

/** Saves the fields, then the status, which the server takes on its own. */
export function useEditControl() {
  return useVerificationMutation(
    async ({ id, fields, status }: { id: number; fields: ControlInput; status?: ControlStatus }) => {
      const saved = await api.patch<Control>(`/controls/${id}/`, fields)
      if (!status) return saved
      return api.post<MaybeWaiting<Control>>(`/controls/${id}/change_status/`, { status })
    }
  )
}

export function useChangeStatus() {
  return useVerificationMutation(
    ({ id, status, reason }: { id: number; status: ControlStatus; reason?: string }) =>
      api.post<MaybeWaiting<Control>>(`/controls/${id}/change_status/`, { status, reason })
  )
}

export interface DeletedControls {
  deleted: Control[]
  /** Out of use, with its record kept. */
  kept: Control[]
  waiting: Control[]
  failed: Array<{ control: Control; error: unknown }>
}

async function deleteOne(control: Control, reason: string): Promise<'deleted' | 'kept' | 'waiting'> {
  if (!control.hasReviewedEvidence) {
    await api.delete<void>(`/controls/${control.id}/`)
    return 'deleted'
  }
  const answer = await api.post<MaybeWaiting<Control>>(`/controls/${control.id}/change_status/`, {
    status: statusWhenKept(control.status),
    reason,
  })
  return answer.waitingForApproval ? 'waiting' : 'kept'
}

/** One by one: a control that can't be deleted doesn't stop the others. */
export function useDeleteControls() {
  return useVerificationMutation(
    async ({ controls, reason }: { controls: Control[]; reason: string }) => {
      const outcome: DeletedControls = { deleted: [], kept: [], waiting: [], failed: [] }
      for (const control of controls) {
        try {
          outcome[await deleteOne(control, reason)].push(control)
        } catch (error) {
          outcome.failed.push({ control, error })
        }
      }
      return outcome
    }
  )
}
