import { usePortfolioItems } from '@/features/portfolio/api/portfolio'
import { idsBelow } from '@/lib/tree'
import { useControls } from '../../api/controls'
import { useRequirements } from '../../api/requirements'
import type { PlanTestInput } from '../../types/plan'
import { looseControls, pickerRows, testsFor } from './test-picker'

export interface PickedTests {
  ticked: Set<string>
  exploratory: string
}

export const NOTHING_PICKED: PickedTests = { ticked: new Set(), exploratory: '' }

/** The tests of what is ticked, for a plan on the item. */
export function useTestPicker(portfolioItemId: number, picked: PickedTests) {
  const { data: items = [] } = usePortfolioItems()
  const { data: requirements, error } = useRequirements(portfolioItemId, true)
  const { data: controls } = useControls(portfolioItemId, true)
  const names = new Map(items.map((item) => [item.id, item.name]))
  const rows = pickerRows(requirements ?? [], names)
  const loose = looseControls(controls ?? [], rows, idsBelow(items, portfolioItemId))
  const exploratory = picked.exploratory.trim()
  const tests: PlanTestInput[] = [
    ...testsFor(picked.ticked, rows, loose),
    ...(exploratory ? [{ portfolioItem: portfolioItemId, name: exploratory }] : []),
  ]
  return { rows, loose, tests, error, isLoading: !requirements || !controls }
}
