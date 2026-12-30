import { describe, expect, it, vi } from 'vitest'
import { useDeleteComponent } from '../api/threats'
import { countermeasureKeys, threatKeys } from '../api/threats'
import { riskKeys } from '../api/risks'

const invalidateQueries = vi.fn()

// The node environment renders no components, so the hook is run directly:
// useMutation hands back its options and the client records what is refreshed.
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries }),
  useMutation: (options: unknown) => options,
}))

describe('useDeleteComponent', () => {
  it('refreshes the risks and controls that the component took with it', () => {
    const mutation = useDeleteComponent() as unknown as { onSuccess: () => void }
    mutation.onSuccess()

    const keys = invalidateQueries.mock.calls.map(([options]) => options.queryKey)
    expect(keys).toContainEqual(threatKeys.all)
    expect(keys).toContainEqual(riskKeys.all)
    expect(keys).toContainEqual(countermeasureKeys.all)
    expect(keys).toContainEqual(['countermeasures-in-use'])
  })
})
