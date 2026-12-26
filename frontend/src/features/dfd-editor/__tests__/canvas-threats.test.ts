import { describe, expect, it } from 'vitest'
import { makeTarget, makeThreat } from '@/features/threat-models/__tests__/threat-fixtures'
import { countActiveOnCanvas, nameOfShape, targetOfShape, threatsOn } from '../lib/canvas-threats'
import type { DiagramEdge, DiagramNode } from '../types'

const onGateway = { ...makeTarget('component', 7), nodeId: 'node-1' }
const onFlow = { ...makeTarget('flow', 21), edgeId: 'edge-1' }

describe('the threats of a shape', () => {
  const both = makeThreat(1, { targets: [onGateway, onFlow] })
  const accepted = makeThreat(2, { targets: [onGateway], triageStatus: 'accept' })
  const wholeSystem = makeThreat(3, { wholeSystem: true })
  const threats = [both, accepted, wholeSystem]

  it('are those that apply to it, not to the whole system', () => {
    expect(threatsOn({ type: 'component', id: 7 }, threats)).toEqual([both, accepted])
    expect(threatsOn({ type: 'zone', id: 7 }, threats)).toEqual([])
    expect(threatsOn({ type: 'component', id: 7 }, undefined)).toEqual([])
  })

  it('are counted on its badge unless they were set aside', () => {
    expect(countActiveOnCanvas(threats, 'node-1')).toBe(1)
    expect(countActiveOnCanvas(threats, 'edge-1')).toBe(1)
    expect(countActiveOnCanvas(threats, 'node-2')).toBe(0)
  })
})

describe('targetOfShape', () => {
  const analysis = {
    nodeComponentMap: { 'node-1': { componentId: 7, dfdId: null, dfdName: null } },
    edgeFlowMap: { 'edge-1': { flowId: 21, dfdId: null, dfdName: null } },
  }
  const node = (type: string, data = {}) => ({ id: 'node-1', type, data }) as unknown as DiagramNode
  const edge = (type: string, data = {}) =>
    ({ id: 'edge-1', type, source: 'a', target: 'b', data }) as unknown as DiagramEdge

  it('finds each kind of shape', () => {
    expect(targetOfShape(node('process'), analysis)).toEqual({ type: 'component', id: 7 })
    expect(targetOfShape(node('process', { componentId: 9 }), analysis)).toEqual({ type: 'component', id: 9 })
    expect(targetOfShape(node('trustZone', { trustZoneId: 3 }), analysis)).toEqual({ type: 'zone', id: 3 })
    expect(targetOfShape(edge('dataFlow'), analysis)).toEqual({ type: 'flow', id: 21 })
    expect(targetOfShape(edge('trustBoundary', { trustBoundaryId: 5 }), analysis)).toEqual({
      type: 'boundary',
      id: 5,
    })
  })

  it('has none before the first save', () => {
    expect(targetOfShape(node('process'), undefined)).toBeNull()
    expect(targetOfShape(node('trustZone'), analysis)).toBeNull()
  })

  it('names a shape without a label by its kind', () => {
    expect(nameOfShape(node('trustZone', { label: '' }))).toBe('Zone')
    expect(nameOfShape(edge('dataFlow', { label: 'Payment' }))).toBe('Payment')
  })
})
