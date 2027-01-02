/** What a person may do with one test, and what it came to. */

import i18n from '@/i18n'
import type { Evidence } from '../../types/evidence'
import type { PlanTestInput } from '../../types/plan'

export interface TestRights {
  userId: number | undefined
  /** Write on Verifications for the test's item. */
  canWrite: boolean
  /** Approve on Verifications for the test's item. */
  canApprove: boolean
  /** The plan's owner, or Approve: the API's `canManage`. */
  canManage: boolean
  isClosed: boolean
}

export type TestAction = 'record' | 'edit' | 'review' | 'retest' | 'requirement' | 'remove'

export const hasFailed = (test: Evidence) => test.targets.some((target) => target.outcome === 'fail')

export function testActions(test: Evidence, rights: TestRights): TestAction[] {
  const { canWrite, canApprove, canManage, isClosed, userId } = rights
  const actions: Array<TestAction | false> = [
    test.state === 'open' && canWrite && !isClosed && 'record',
    test.state === 'awaiting-review' && canApprove && 'review',
    test.state === 'awaiting-review' && canWrite && test.addedBy?.id === userId && 'edit',
    test.state === 'reviewed' && hasFailed(test) && canWrite && !isClosed && 'retest',
    test.state === 'reviewed' && test.isExploratory && canWrite && 'requirement',
    test.state !== 'reviewed' && canManage && !isClosed && 'remove',
  ]
  return actions.filter((action): action is TestAction => action !== false)
}

export function retestOf(test: Evidence): PlanTestInput {
  return {
    portfolioItem: test.portfolioItem,
    name: /\bretest$/i.test(test.name) ? test.name : i18n.t('verifications:planTests.retest', { name: test.name }),
    controls: test.targets.flatMap((target) => (target.control ? [target.control] : [])),
    requirements: test.targets.flatMap((target) =>
      target.requirement ? [target.requirement] : []
    ),
  }
}
