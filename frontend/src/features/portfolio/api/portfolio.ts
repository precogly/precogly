/** The portfolio tree and which OUs reach its items. */

import { skipToken, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useAccessMutation } from '@/features/organization/api/organizations'
import type { ItemDeletePreview } from '@/features/organization/lib/what-goes'
import type {
  AccessLevels,
  AddMemberResponse,
  NodeType,
  Person,
} from '@/features/organization/types/organization'
import type {
  ItemSharing,
  OrgUnitAccess,
  PersonAccess,
  PortfolioItem,
  PortfolioItemInput,
  ShareItemInput,
} from '@/features/portfolio/types/portfolio'

export const portfolioKeys = {
  all: ['portfolio-items'] as const,
  list: ['portfolio-items', 'list'] as const,
  /** Every item, also those the Admin can't open. */
  managed: ['portfolio-items', 'managed'] as const,
  detail: (id: number) => ['portfolio-items', id] as const,
  people: (id: number) => ['portfolio-items', id, 'people'] as const,
  types: ['portfolio-item-types'] as const,
  orgUnitAccess: ['org-unit-access'] as const,
  personAccess: ['person-access'] as const,
  sharing: (id: number) => ['portfolio-items', id, 'sharing'] as const,
}

/** The items the person can reach. */
export function usePortfolioItems() {
  return useQuery({
    queryKey: portfolioKeys.list,
    queryFn: () => api.get<PortfolioItem[]>('/portfolio-items/'),
  })
}

/** Every item, for Settings. Admins only. */
export function useManagedPortfolioItems() {
  return useQuery({
    queryKey: portfolioKeys.managed,
    queryFn: () => api.get<PortfolioItem[]>('/portfolio-items/?manage=true'),
  })
}

export function usePortfolioItem(id: number | undefined) {
  return useQuery({
    queryKey: portfolioKeys.detail(id ?? 0),
    queryFn: id ? () => api.get<PortfolioItem>(`/portfolio-items/${id}/`) : skipToken,
    retry: false,
  })
}

/** Who can reach the item, for owner and assignee pickers. */
export function useItemPeople(id: number | undefined) {
  return useQuery({
    queryKey: portfolioKeys.people(id ?? 0),
    queryFn: id ? () => api.get<Person[]>(`/portfolio-items/${id}/people/`) : skipToken,
  })
}

export function useCreatePortfolioItem() {
  return useAccessMutation((input: PortfolioItemInput) =>
    api.post<PortfolioItem>('/portfolio-items/', input)
  )
}

export function useUpdatePortfolioItem() {
  return useAccessMutation(({ id, data }: { id: number; data: PortfolioItemInput }) =>
    api.patch<PortfolioItem>(`/portfolio-items/${id}/`, data)
  )
}

/** What deleting the item takes with it. Admins only. */
export function useItemDeletePreview(id: number | undefined) {
  return useQuery({
    queryKey: ['portfolio-items', id, 'delete-preview'],
    queryFn: id
      ? () => api.get<ItemDeletePreview>(`/portfolio-items/${id}/delete-preview/`)
      : skipToken,
    gcTime: 0,
  })
}

export function useDeletePortfolioItem() {
  return useAccessMutation((id: number) => api.delete<void>(`/portfolio-items/${id}/`))
}

export function usePortfolioItemTypes() {
  return useQuery({
    queryKey: portfolioKeys.types,
    queryFn: () => api.get<NodeType[]>('/portfolio-item-types/'),
  })
}

/** Saves the whole ordered list; a type left out is deleted. */
export function useSavePortfolioItemTypes() {
  return useAccessMutation((types: NodeType[]) =>
    api.put<NodeType[]>('/portfolio-item-types/', types)
  )
}

export function useOrgUnitAccess() {
  return useQuery({
    queryKey: portfolioKeys.orgUnitAccess,
    queryFn: () => api.get<OrgUnitAccess[]>('/org-unit-access/'),
  })
}

export function useGiveAccess() {
  return useAccessMutation((input: { portfolioItem: number; orgUnit: number }) =>
    api.post<OrgUnitAccess>('/org-unit-access/', input)
  )
}

export function useRemoveAccess() {
  return useAccessMutation((id: number) => api.delete<void>(`/org-unit-access/${id}/`))
}

/** Who has access to an item. For the people who may share it. */
export function useItemSharing(id: number) {
  return useQuery({
    queryKey: portfolioKeys.sharing(id),
    queryFn: () => api.get<ItemSharing>(`/portfolio-items/${id}/sharing/`),
  })
}

export function usePersonAccess() {
  return useQuery({
    queryKey: portfolioKeys.personAccess,
    queryFn: () => api.get<PersonAccess[]>('/person-access/'),
  })
}

/** At once with someone who has an account; anyone else is invited. */
export function useShareItem() {
  return useAccessMutation((input: ShareItemInput) =>
    api.post<AddMemberResponse>('/person-access/', input)
  )
}

export function useUpdatePersonAccess() {
  return useAccessMutation(({ id, data }: { id: number; data: AccessLevels }) =>
    api.patch<PersonAccess>(`/person-access/${id}/`, data)
  )
}

export function useRemovePersonAccess() {
  return useAccessMutation((id: number) => api.delete<void>(`/person-access/${id}/`))
}
