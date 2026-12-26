import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { deleteWarnings, showDeleteWarnings } from '../api/delete-warnings'

vi.mock('sonner', () => ({ toast: { warning: vi.fn() } }))

describe('deleteWarnings', () => {
  it('names the threats that went, the requirements left open and the controls that changed', () => {
    expect(
      deleteWarnings({
        deletedThreats: ['T7 Plain HTTP accepted'],
        requirementsLeftOpen: [
          { id: 4, code: 'R4', name: 'Mitigate it', status: 'met', suggestedReason: '' },
        ],
        warnings: ['C3 now applies everywhere T9 does.'],
      })
    ).toEqual([
      'T7 Plain HTTP accepted was deleted with it.',
      'R4 Mitigate it stays open. Close it if nobody needs it any more.',
      'C3 now applies everywhere T9 does.',
    ])
  })

  it('has nothing to say about an empty answer', () => {
    expect(deleteWarnings(undefined)).toEqual([])
    expect(deleteWarnings({})).toEqual([])
  })
})

describe('showDeleteWarnings', () => {
  beforeEach(() => vi.mocked(toast.warning).mockClear())

  it('shows one toast, and none without warnings', () => {
    showDeleteWarnings([])
    expect(toast.warning).not.toHaveBeenCalled()
    showDeleteWarnings(['a', 'b'])
    expect(toast.warning).toHaveBeenCalledOnce()
  })
})
