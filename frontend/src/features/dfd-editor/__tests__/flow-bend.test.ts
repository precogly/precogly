import { describe, it, expect } from 'vitest'
import { Position, getBezierPath } from '@xyflow/react'
import { getBentPath, getFlowShift, isReverseFlow } from '../lib/flow-bend'

const request = { source: 'a', target: 'b', sourceHandle: 'right-source', targetHandle: 'left-target' }
const reply = { source: 'b', target: 'a', sourceHandle: 'left-source', targetHandle: 'right-target' }

describe('isReverseFlow', () => {
  it('finds a flow that runs back along the same line', () => {
    expect(isReverseFlow(request, reply)).toBe(true)
    expect(isReverseFlow({ source: 'a', target: 'b' }, { source: 'b', target: 'a', sourceHandle: null })).toBe(true)
  })

  it('ignores other flows', () => {
    expect(isReverseFlow(request, request)).toBe(false)
    expect(isReverseFlow(request, { ...reply, target: 'c' })).toBe(false)
    expect(isReverseFlow(request, { ...reply, sourceHandle: 'bottom-source' })).toBe(false)
    expect(isReverseFlow({ source: 'a', target: 'a' }, { source: 'a', target: 'a' })).toBe(false)
  })
})

describe('getBentPath', () => {
  const there = {
    sourceX: 100,
    sourceY: 50,
    sourcePosition: Position.Right,
    targetX: 400,
    targetY: 90,
    targetPosition: Position.Left,
  }
  const back = {
    sourceX: 400,
    sourceY: 90,
    sourcePosition: Position.Left,
    targetX: 100,
    targetY: 50,
    targetPosition: Position.Right,
  }
  const bend = (flow: typeof there) =>
    getBentPath(flow, getFlowShift(flow.sourceX, flow.sourceY, flow.targetX, flow.targetY))

  it('leaves a flow without a shift alone', () => {
    expect(getBentPath(there, { x: 0, y: 0 })).toEqual(getBezierPath(there).slice(0, 3))
  })

  it('keeps the ends and moves the middle by the shift', () => {
    const [path, labelX, labelY] = getBentPath(there, { x: 0, y: 30 })
    // The control points move by 40, a third more than the middle.
    expect(path).toBe('M100,50 C250,90 250,130 400,90')
    expect([labelX, labelY]).toEqual([250, 100])
  })

  it('moves opposite flows to different sides', () => {
    const [, thereX, thereY] = bend(there)
    const [, backX, backY] = bend(back)
    expect(thereY - backY).toBeGreaterThan(70)
    expect((thereX + backX) / 2).toBeCloseTo(250)
    expect((thereY + backY) / 2).toBeCloseTo(70)
  })
})
