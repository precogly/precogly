/** Threat actors and threat sources. backend/apps/threats/views.py */

import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { invalidateThreatReaders } from './threats'

export interface ThreatPersona {
  id: number
  threatModel: number
  symbolicName: string
  name: string
  description: string
  isPerson: boolean
  maliciousIntent: boolean
  skillLevel: string
  motivation: string
  resources: string
  objectives: string
  /** Threats citing the persona; shown before a delete. */
  threatCount?: number
}

export type ThreatPersonaInput = Pick<ThreatPersona, 'symbolicName' | 'name'> &
  Partial<Omit<ThreatPersona, 'id' | 'threatModel' | 'threatCount'>>

const personaKey = (threatModelId: string) => ['threat-models', threatModelId, 'personas'] as const

export function useThreatPersonas(threatModelId: string | null | undefined) {
  return useQuery({
    queryKey: personaKey(threatModelId ?? ''),
    queryFn: threatModelId
      ? () => api.get<ThreatPersona[]>(`/threat-models/${threatModelId}/threat-personas/`)
      : skipToken,
  })
}

function usePersonaMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSuccess: () => invalidateThreatReaders(queryClient) })
}

export function useCreateThreatPersona(threatModelId: string) {
  return usePersonaMutation((data: ThreatPersonaInput) =>
    api.post<ThreatPersona>(`/threat-models/${threatModelId}/threat-personas/`, data)
  )
}

export function useUpdateThreatPersona(threatModelId: string) {
  return usePersonaMutation(
    ({ personaId, data }: { personaId: number; data: Partial<ThreatPersonaInput> }) =>
      api.patch<ThreatPersona>(`/threat-models/${threatModelId}/threat-personas/${personaId}/`, data)
  )
}

/** Deleting a persona clears the key on its threats. */
export function useDeleteThreatPersona(threatModelId: string) {
  return usePersonaMutation((personaId: number) =>
    api.delete<void>(`/threat-models/${threatModelId}/threat-personas/${personaId}/`)
  )
}

export interface ThreatSource {
  id: number
  name: string
  slug: string
  description: string
}

export function useThreatSources() {
  return useQuery({
    queryKey: ['threat-sources'],
    queryFn: () => api.get<ThreatSource[]>('/threat-sources/'),
    staleTime: Infinity,
  })
}
