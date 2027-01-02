import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { announceChange } from '../api/approvals'
import { approvalRight } from '../components/approval-rights'

vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

describe('announceChange', () => {
  it('says a 202 answer waits for approval, not that it happened', () => {
    announceChange({ waitingForApproval: { id: 1 } }, 'Decommissioned')
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('Waiting for approval'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('confirms a change that happened', () => {
    announceChange({ id: 9 }, 'Decommissioned')
    expect(toast.success).toHaveBeenCalledWith('Decommissioned')
  })
})

describe('approving your own submission', () => {
  it('follows the Second approver setting', () => {
    expect(approvalRight(1, 2, 'strict', false)).toBe('approve')
    expect(approvalRight(1, 1, 'off', false)).toBe('approve')
    expect(approvalRight(1, 1, 'admin-override', true)).toBe('override')
    expect(approvalRight(1, 1, 'admin-override', false)).toBe('none')
    expect(approvalRight(1, 1, 'strict', true)).toBe('none')
  })
})
