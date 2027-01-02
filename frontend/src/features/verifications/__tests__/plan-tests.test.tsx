import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { retestOf, testActions, type TestRights } from '../components/plans/plan-tests'
import { PlanTestTable } from '../components/plans/PlanTestTable'
import type { Evidence } from '../types/evidence'

const test = (id: number, values: Partial<Evidence>): Evidence =>
  ({
    id,
    portfolioItem: 2,
    itemName: 'Wallet API',
    name: `Test ${id}`,
    text: '',
    links: [],
    state: 'open',
    targets: [],
    isExploratory: false,
    createdRequirements: [],
    addedBy: null,
    reviewedAt: null,
    ...values,
  }) as Evidence

const tester = { id: 5, name: 'K. Ito', email: 'ito@example.com' }
const outsideTester: TestRights = {
  userId: 5,
  canWrite: true,
  canApprove: false,
  canManage: false,
  isClosed: false,
}
const open = test(1, {})
const mine = test(2, { state: 'awaiting-review', addedBy: tester })
const failed = test(3, {
  state: 'reviewed',
  name: 'CloudTrail',
  targets: [{ id: 1, control: 11, requirement: null, label: 'C11', outcome: 'fail' }] as never,
})

describe('a plan for someone who records but does not review', () => {
  it('offers recording, editing their own result and retesting, never review or remove', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <PlanTestTable
          tests={[open, mine, failed]}
          rightsOn={() => outsideTester}
          onAction={() => {}}
        />
      </MemoryRouter>
    )
    expect(markup).toContain('Record result')
    expect(markup).toContain('>Edit<')
    expect(markup).toContain('>Retest<')
    expect(markup).not.toContain('>Review<')
    expect(markup).not.toContain('>Remove<')
  })

  it('changes nothing in a closed plan', () => {
    const closed = { ...outsideTester, isClosed: true }
    expect(testActions(open, closed)).toEqual([])
    expect(testActions(failed, closed)).toEqual([])
  })

  it('lets a reviewer review and the manager remove', () => {
    const reviewer = { ...outsideTester, userId: 1, canApprove: true, canManage: true }
    expect(testActions(mine, reviewer)).toEqual(['review', 'remove'])
  })

  it('retests what a failed test covered', () => {
    expect(retestOf(failed)).toEqual({
      portfolioItem: 2,
      name: 'CloudTrail retest',
      controls: [11],
      requirements: [],
    })
  })
})
