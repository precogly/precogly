import { describe, expect, it } from 'vitest'
import type { NodeChange } from '@xyflow/react'
import { isDisplayOnlyChange, withoutDisplayOnlyData } from '../lib/display-changes'
import type { DiagramNode } from '../types'

const shape = {
  id: 'process-1',
  type: 'process',
  position: { x: 0, y: 0 },
  data: { label: 'Checkout', isNewlyInserted: true },
} as DiagramNode

const replaceWith = (item: DiagramNode): NodeChange<DiagramNode> => ({ type: 'replace', id: item.id, item })
const withData = (data: Record<string, unknown>) => ({ ...shape, data: { ...shape.data, ...data } }) as DiagramNode

describe('isDisplayOnlyChange', () => {
  it('is true when only display flags or the selection differ', () => {
    expect(isDisplayOnlyChange(replaceWith(withData({ isNewlyInserted: false })), [shape])).toBe(true)
    expect(isDisplayOnlyChange(replaceWith(withData({ isInlineEditing: true })), [shape])).toBe(true)
    expect(isDisplayOnlyChange(replaceWith({ ...shape, selected: true }), [shape])).toBe(true)
  })

  it('is false when the diagram itself changes, even together with a flag', () => {
    expect(isDisplayOnlyChange(replaceWith(withData({ label: 'Basket', isInlineEditing: false })), [shape])).toBe(false)
    expect(isDisplayOnlyChange(replaceWith({ ...shape, position: { x: 5, y: 0 } }), [shape])).toBe(false)
    expect(isDisplayOnlyChange(replaceWith({ ...shape, parentId: 'zone-1' }), [shape])).toBe(false)
  })

  it('is false for adding, removing and unknown shapes', () => {
    expect(isDisplayOnlyChange({ type: 'add', item: shape }, [])).toBe(false)
    expect(isDisplayOnlyChange({ type: 'remove', id: shape.id }, [shape])).toBe(false)
    expect(isDisplayOnlyChange(replaceWith(shape), [])).toBe(false)
  })
})

it('withoutDisplayOnlyData keeps everything else', () => {
  expect(withoutDisplayOnlyData(shape)).toEqual({ ...shape, data: { label: 'Checkout' } })
})
