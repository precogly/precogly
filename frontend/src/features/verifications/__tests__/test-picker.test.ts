import { describe, expect, it } from 'vitest'
import {
  controlKey,
  looseControls,
  pickerRows,
  testsFor,
  toggleRequirement,
} from '../components/plans/test-picker'
import type { Control } from '../types/control'
import type { Requirement } from '../types/requirement'

const linked = (id: number, verification: string, ownedByItem = 2) => ({
  portfolioItem: 2,
  id,
  displayNumber: `C${id}`,
  name: 'control',
  verification,
  ownedByItem,
  counts: true,
})

const requirement = (id: number, controls: ReturnType<typeof linked>[]) =>
  ({
    id,
    code: `R${id}`,
    frameworkName: '',
    name: 'requirement',
    closedAt: null,
    statuses: [{ portfolioItem: 2, itemName: 'Card', status: 'not-checked' }],
    controls,
  }) as unknown as Requirement

describe('what a plan tests', () => {
  const rows = pickerRows(
    [
      requirement(1, [linked(9, 'not-checked'), linked(3, 'verified'), linked(4, 'failing', 1)]),
      requirement(2, [linked(9, 'not-checked')]),
    ],
    new Map()
  )

  it('ticks the unproven controls of a ticked requirement, and tests each once', () => {
    let ticked = toggleRequirement(new Set(), rows[0])
    ticked = toggleRequirement(ticked, rows[1])
    // C3 is Verified, and C4 is tested on the item that owns it.
    expect(testsFor(ticked, rows, [])).toEqual([
      { portfolioItem: 2, requirements: [1] },
      { portfolioItem: 2, requirements: [2] },
      { portfolioItem: 2, controls: [9] },
    ])
    expect(testsFor(toggleRequirement(ticked, rows[0]), rows, [])).toHaveLength(2)
  })

  it('lists own controls with no requirement', () => {
    const controls = [
      { id: 9, portfolioItem: 2 },
      { id: 11, portfolioItem: 2 },
      { id: 12, portfolioItem: 1 },
    ] as Control[]
    const loose = looseControls(controls, rows, new Set([2]))
    expect(loose.map((control) => control.id)).toEqual([11])
    expect(testsFor(new Set([controlKey(11)]), rows, loose)).toEqual([
      { portfolioItem: 2, controls: [11] },
    ])
  })
})
