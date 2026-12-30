/** "What to test": each requirement of each item with its controls. Each tick becomes one test. */

import i18n from '@/i18n'
import { requirementText } from '@/features/compliance/lib/requirement-text'
import type { Control } from '../../types/control'
import type { PlanTestInput } from '../../types/plan'
import type { Requirement, RequirementStatus } from '../../types/requirement'
import type { Verification } from '@/types/verification'
import { requirementLabel } from '../format'

export interface PickerControl {
  id: number
  label: string
  verification: Verification
  /** The item that owns it, where it is tested. */
  itemId: number
  itemName: string
  testable: boolean
}

export interface PickerRow {
  /** Also the tick's key. */
  key: string
  requirementId: number
  itemId: number
  itemName: string
  label: string
  status: RequirementStatus
  controls: PickerControl[]
}

export const requirementKey = (itemId: number, requirementId: number) =>
  `r${requirementId}:${itemId}`

/** A control has one tick wherever it shows. */
export const controlKey = (controlId: number) => `c${controlId}`

export function pickerRows(
  requirements: Requirement[],
  itemNames: Map<number, string>
): PickerRow[] {
  return requirements
    .filter((requirement) => !requirement.closedAt)
    .flatMap((requirement) =>
      requirement.statuses
        .filter((entry) => entry.status !== 'not-applicable')
        .map((entry) => ({
          key: requirementKey(entry.portfolioItem, requirement.id),
          requirementId: requirement.id,
          itemId: entry.portfolioItem,
          itemName: entry.itemName,
          label: `${requirementLabel({
            code: requirement.code,
            framework: requirement.frameworkName,
          })} ${requirementText(requirement)}`,
          status: entry.status,
          controls: requirement.controls
            .filter((control) => control.portfolioItem === entry.portfolioItem && control.counts)
            .map((control) => ({
              id: control.id,
              label: `${control.displayNumber} ${control.name}`,
              verification: control.verification,
              itemId: control.ownedByItem,
              itemName: itemNames.get(control.ownedByItem) ?? i18n.t('verifications:testPicker.anotherItem'),
              testable: control.ownedByItem === entry.portfolioItem,
            })),
        }))
    )
}

/** The plan's items' own controls that no listed requirement has. */
export function looseControls(
  controls: Control[],
  rows: PickerRow[],
  coveredItemIds: Set<number>
): PickerControl[] {
  const shown = new Set(rows.flatMap((row) => row.controls.map((control) => control.id)))
  return controls
    .filter(
      (control) =>
        coveredItemIds.has(control.portfolioItem) &&
        !shown.has(control.id) &&
        control.status !== 'rejected' &&
        control.status !== 'decommissioned'
    )
    .map((control) => ({
      id: control.id,
      label: `${control.displayNumber} ${control.name}`,
      verification: control.verification,
      itemId: control.portfolioItem,
      itemName: control.itemName,
      testable: true,
    }))
}

export function searchRows(rows: PickerRow[], search: string, notVerifiedOnly: boolean) {
  const wanted = search.trim().toLowerCase()
  return rows.filter(
    (row) =>
      (!notVerifiedOnly || row.status !== 'met') &&
      (row.label.toLowerCase().includes(wanted) ||
        row.controls.some((control) => control.label.toLowerCase().includes(wanted)))
  )
}

/** Ticking a requirement also ticks its controls that are not yet Verified. */
export function toggleRequirement(ticked: Set<string>, row: PickerRow): Set<string> {
  const next = new Set(ticked)
  if (next.delete(row.key)) return next
  next.add(row.key)
  for (const control of row.controls) {
    if (control.testable && control.verification !== 'verified') next.add(controlKey(control.id))
  }
  return next
}

export function testsFor(
  ticked: Set<string>,
  rows: PickerRow[],
  loose: PickerControl[]
): PlanTestInput[] {
  const requirementTests = rows
    .filter((row) => ticked.has(row.key))
    .map((row) => ({ portfolioItem: row.itemId, requirements: [row.requirementId] }))
  const controls = new Map(
    [...rows.flatMap((row) => row.controls), ...loose]
      .filter((control) => control.testable && ticked.has(controlKey(control.id)))
      .map((control) => [control.id, control])
  )
  return [
    ...requirementTests,
    ...[...controls.values()].map((control) => ({
      portfolioItem: control.itemId,
      controls: [control.id],
    })),
  ]
}
