/** The organization's settings, OUs, people and invitations. */

import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getPage } from '@/lib/api'
import type { OrgUnitDeletePreview } from '@/features/organization/lib/what-goes'
import type {
  AccessChange,
  Account,
  AccessLevels,
  AddMemberInput,
  AddMemberResponse,
  EmailSettings,
  EmailSettingsInput,
  Invitation,
  InvitationDetails,
  Membership,
  MyAccess,
  NodeType,
  OrgUnit,
  OrgUnitInput,
  Organization,
  Scope,
  SetupChecklist,
  SetupStep,
  UpdateOrganizationInput,
} from '@/features/organization/types/organization'

export const organizationKeys = {
  organization: ['organization'] as const,
  myAccess: ['my-access'] as const,
  scope: ['my-scope'] as const,
  orgUnits: ['org-units'] as const,
  orgUnitTypes: ['org-unit-types'] as const,
  people: ['people'] as const,
  invitations: ['invitations'] as const,
  emailSettings: ['email-settings'] as const,
  setupChecklist: ['setup-checklist'] as const,
  accessChanges: ['access-changes'] as const,
  invitation: (token: string) => ['invitation', token] as const,
}

/**
 * What a change to the trees or to people can affect: who reaches what, and
 * so nearly every list. Cheaper to refetch than to reason about.
 */
export function useAccessMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries() })
}

/** Who changed access, settings and the portfolio, newest first. Admins only. */
export function useAccessChanges() {
  return useInfiniteQuery({
    queryKey: organizationKeys.accessChanges,
    queryFn: ({ pageParam }) =>
      getPage<AccessChange>('/access-changes/', { page: pageParam, pageSize: 50 }),
    initialPageParam: 1,
    getNextPageParam: (page, _pages, pageNumber) => (page.next ? pageNumber + 1 : undefined),
    staleTime: 0,
  })
}

export function useMyAccess() {
  return useQuery({
    queryKey: organizationKeys.myAccess,
    queryFn: () => api.get<MyAccess>('/my-access/'),
  })
}

/** Null for an account nobody has added to an OU yet. */
export function useOrganization() {
  return useQuery({
    queryKey: organizationKeys.organization,
    queryFn: async () => (await api.get<Organization[]>('/organizations/'))[0] ?? null,
  })
}

export function useUpdateOrganization() {
  return useAccessMutation(({ id, data }: { id: number; data: UpdateOrganizationInput }) =>
    api.patch<Organization>(`/organizations/${id}/`, data)
  )
}

// OUs

export function useOrgUnits() {
  return useQuery({
    queryKey: organizationKeys.orgUnits,
    queryFn: () => api.get<OrgUnit[]>('/org-units/'),
  })
}

export function useCreateOrgUnit() {
  return useAccessMutation((input: OrgUnitInput) => api.post<OrgUnit>('/org-units/', input))
}

export function useUpdateOrgUnit() {
  return useAccessMutation(({ id, data }: { id: number; data: Partial<OrgUnitInput> }) =>
    api.patch<OrgUnit>(`/org-units/${id}/`, data)
  )
}

/** What deleting the OU does to its members and items. Admins only. */
export function useOrgUnitDeletePreview(id: number | undefined) {
  return useQuery({
    queryKey: ['org-units', id, 'delete-preview'],
    queryFn: id
      ? () => api.get<OrgUnitDeletePreview>(`/org-units/${id}/delete-preview/`)
      : skipToken,
    gcTime: 0,
  })
}

export function useDeleteOrgUnit() {
  return useAccessMutation((id: number) => api.delete<void>(`/org-units/${id}/`))
}

export function useOrgUnitTypes() {
  return useQuery({
    queryKey: organizationKeys.orgUnitTypes,
    queryFn: () => api.get<NodeType[]>('/org-unit-types/'),
  })
}

/** Saves the whole ordered list; a type left out is deleted. */
export function useSaveOrgUnitTypes() {
  return useAccessMutation((types: NodeType[]) => api.put<NodeType[]>('/org-unit-types/', types))
}

// People

type MembershipChange = Partial<AccessLevels & { isOrgUnitAdmin: boolean }>

export function usePeople() {
  return useQuery({
    queryKey: organizationKeys.people,
    queryFn: () => api.get<Account[]>('/people/'),
  })
}

export function useUpdatePerson() {
  return useAccessMutation(
    ({ id, data }: { id: number; data: Partial<Pick<Account, 'name' | 'isAdmin' | 'isActive'>> }) =>
      api.patch<Account>(`/people/${id}/`, data)
  )
}

/** Recorded by the server: whoever holds the link can sign in as that person. */
export function useCopyResetLink() {
  return useMutation({
    mutationFn: (personId: number) => api.post<{ link: string }>(`/people/${personId}/reset-link/`),
  })
}

export function useSendReset() {
  return useMutation({
    mutationFn: (personId: number) =>
      api.post<{ sentTo: string }>(`/people/${personId}/send-reset/`),
  })
}

export function useAddMember() {
  return useAccessMutation((input: AddMemberInput) =>
    api.post<AddMemberResponse>('/memberships/', input)
  )
}

export function useUpdateMembership() {
  return useAccessMutation(({ id, data }: { id: number; data: MembershipChange }) =>
    api.patch<Membership>(`/memberships/${id}/`, data)
  )
}

export function useDeleteMembership() {
  return useAccessMutation((id: number) => api.delete<void>(`/memberships/${id}/`))
}

export function useInvitations() {
  return useQuery({
    queryKey: organizationKeys.invitations,
    queryFn: () => api.get<Invitation[]>('/invitations/'),
  })
}

export function useUpdateInvitation() {
  return useAccessMutation(({ id, data }: { id: number; data: MembershipChange }) =>
    api.patch<Invitation>(`/invitations/${id}/`, data)
  )
}

export function useCancelInvitation() {
  return useAccessMutation((id: number) => api.delete<void>(`/invitations/${id}/`))
}

export function useRenewInvitation() {
  return useAccessMutation((id: number) =>
    api.post<AddMemberResponse>(`/invitations/${id}/renew/`)
  )
}

/** The page behind an invitation link; works signed out. */
export function useInvitationDetails(token: string) {
  return useQuery({
    queryKey: organizationKeys.invitation(token),
    queryFn: () => api.get<InvitationDetails>(`/invite/${encodeURIComponent(token)}/`),
    retry: false,
  })
}

export function useAcceptInvitation() {
  return useAccessMutation((token: string) =>
    api.post<MyAccess>(`/invite/${encodeURIComponent(token)}/`)
  )
}

// Email

export function useEmailSettings() {
  return useQuery({
    queryKey: organizationKeys.emailSettings,
    queryFn: () => api.get<EmailSettings | null>('/email-settings/'),
  })
}

export function useSaveEmailSettings() {
  return useAccessMutation((input: EmailSettingsInput) =>
    api.put<EmailSettings>('/email-settings/', input)
  )
}

export function useDeleteEmailSettings() {
  return useAccessMutation(() => api.delete<void>('/email-settings/'))
}

export function useSendTestEmail() {
  return useMutation({ mutationFn: () => api.post<{ sentTo: string }>('/email-settings/test/') })
}

/** Open to everyone: the sign-in page asks before it offers "Forgot password". */
export function useSignInOptions() {
  return useQuery({
    queryKey: ['sign-in-options'],
    queryFn: () => api.get<{ emailIsSetUp: boolean; canResetByEmail: boolean }>('/sign-in-options/'),
  })
}

// Setup checklist (Admins only)

export function useSetupChecklist(enabled = true) {
  return useQuery({
    queryKey: organizationKeys.setupChecklist,
    queryFn: () => api.get<SetupChecklist>('/setup-checklist/'),
    enabled,
  })
}

export function useUpdateSetupChecklist() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: { step: SetupStep; done: boolean } | { hidden: boolean }) =>
      api.post<SetupChecklist>('/setup-checklist/', change),
    onSuccess: (checklist) => queryClient.setQueryData(organizationKeys.setupChecklist, checklist),
  })
}

// Scope

export function useScope() {
  return useQuery({
    queryKey: organizationKeys.scope,
    queryFn: () => api.get<Scope>('/my-scope/'),
  })
}

export function useSaveScope() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (scope: Scope) => api.put<Scope>('/my-scope/', scope),
    onSuccess: (scope) => queryClient.setQueryData(organizationKeys.scope, scope),
  })
}
