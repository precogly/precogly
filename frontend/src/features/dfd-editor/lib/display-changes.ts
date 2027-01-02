/**
 * Shapes and flows carry a few flags that say how to draw them right now, such as
 * the ring around a new shape. They are not part of the diagram, so changing one
 * is not an edit: nothing to undo and nothing to save.
 */

import type { EdgeChange, NodeChange } from '@xyflow/react'
import type { DiagramEdge, DiagramNode } from '../types'

/** Keys in `data` that describe a moment, not the diagram. */
export const DISPLAY_ONLY_DATA_KEYS: ReadonlySet<string> = new Set([
  'isInlineEditing',
  'isNewlyInserted',
  'lockAnimationKey',
  'receiveChildAnimationKey',
])

type DiagramElement = DiagramNode | DiagramEdge

export function withoutDisplayOnlyData<Element extends DiagramElement>(element: Element): Element {
  const data = element.data as Record<string, unknown> | undefined
  if (!data || !Object.keys(data).some((key) => DISPLAY_ONLY_DATA_KEYS.has(key))) return element
  const keptEntries = Object.entries(data).filter(([key]) => !DISPLAY_ONLY_DATA_KEYS.has(key))
  return { ...element, data: Object.fromEntries(keptEntries) } as Element
}

function hasDifferentValue(before: object, after: object, ignores: (key: string) => boolean): boolean {
  const valuesBefore = before as Record<string, unknown>
  const valuesAfter = after as Record<string, unknown>
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].some((key) => !ignores(key) && !Object.is(valuesBefore[key], valuesAfter[key]))
}

/**
 * Whether React Flow replaced a shape or flow with one that only looks different.
 * It reports every `setNodes` and `setEdges` as a replacement, whatever changed.
 */
export function isDisplayOnlyChange(
  change: NodeChange<DiagramNode> | EdgeChange<DiagramEdge>,
  currentElements: readonly DiagramElement[],
): boolean {
  if (change.type !== 'replace') return false
  const current = currentElements.find((element) => element.id === change.id)
  if (!current) return false
  return (
    !hasDifferentValue(current, change.item, (key) => key === 'data' || key === 'selected') &&
    !hasDifferentValue(current.data ?? {}, change.item.data ?? {}, (key) => DISPLAY_ONLY_DATA_KEYS.has(key))
  )
}
