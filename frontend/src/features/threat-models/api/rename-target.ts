import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { invalidateUseCaseReaders } from './threat-models'

export interface RenamedTarget {
  type: 'component' | 'zone' | 'flow'
  id: number
  name: string
}

/** The server puts the new name on the diagrams too. */
export function useRenameTarget(threatModelId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ type, id, name }: RenamedTarget) =>
      api.patch(`/${type}s/${id}/`, type === 'flow' ? { label: name } : { name }),
    onSuccess: () => {
      // Dropped, not refreshed: the diagram editor starts from what is kept, and
      // would save the old name back.
      queryClient.removeQueries({ queryKey: ['diagram'] })
      invalidateUseCaseReaders(queryClient, threatModelId)
      return Promise.all(
        ['threat-models', 'components', 'zones', 'flows', 'boundaries'].map((root) =>
          queryClient.invalidateQueries({ queryKey: [root] })
        )
      )
    },
  })
}
