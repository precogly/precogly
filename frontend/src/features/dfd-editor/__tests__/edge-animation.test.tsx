import { renderToStaticMarkup } from 'react-dom/server'
import { Position, ReactFlowProvider } from '@xyflow/react'
import { describe, expect, it } from 'vitest'

import { DataFlowEdge } from '../components/edges/DataFlowEdge'
import { withoutEdgeAnimation } from '../lib/edge-animation'
import type { DataFlowEdgeData, DiagramEdge } from '../types'

/**
 * An edge the way a canvas saved before the line showed security stores it:
 * `animated: true` on an encrypted flow.
 */
function savedEncryptedEdge(): DiagramEdge {
  return {
    id: 'edge-1',
    source: 'node-1',
    target: 'node-2',
    type: 'dataFlow',
    animated: true,
    data: { label: 'Login', flowType: 'data', encrypted: true },
  } as DiagramEdge
}

/** The markup DataFlowEdge draws for one edge, outside a canvas. */
function renderEdge(edge: DiagramEdge): string {
  return renderToStaticMarkup(
    <ReactFlowProvider>
      <DataFlowEdge
        id={edge.id}
        source={edge.source}
        target={edge.target}
        sourceX={0}
        sourceY={0}
        targetX={120}
        targetY={0}
        sourcePosition={Position.Right}
        targetPosition={Position.Left}
        data={edge.data as DataFlowEdgeData}
        selected={false}
        animated={edge.animated}
      />
    </ReactFlowProvider>
  )
}

describe('withoutEdgeAnimation', () => {
  it('drops the animated flag a saved canvas carries, keeping the rest of the edge', () => {
    const saved = savedEncryptedEdge()

    const [loaded] = withoutEdgeAnimation([saved])

    // React Flow adds its animated class, and with it its own dash pattern,
    // only for an edge whose flag is set.
    expect(loaded.animated).toBe(false)
    expect(loaded.id).toBe(saved.id)
    expect(loaded.source).toBe(saved.source)
    expect(loaded.target).toBe(saved.target)
    expect(loaded.data).toBe(saved.data)
    expect(saved.animated).toBe(true)
  })

  it('leaves an edge that never carried the flag as the same object', () => {
    const edge = { id: 'edge-2', source: 'a', target: 'b', type: 'dataFlow', data: {} } as DiagramEdge

    expect(withoutEdgeAnimation([edge])[0]).toBe(edge)
  })
})

describe('a saved encrypted flow', () => {
  it('draws solid after the load drops the flag', () => {
    const [loaded] = withoutEdgeAnimation([savedEncryptedEdge()])

    const markup = renderEdge(loaded)

    expect(loaded.animated).toBe(false)
    expect(markup).not.toContain('stroke-dasharray')
  })

  it('keeps the dash pattern of a saved flow that is not encrypted', () => {
    const [loaded] = withoutEdgeAnimation([
      {
        id: 'edge-3',
        source: 'node-1',
        target: 'node-2',
        type: 'dataFlow',
        animated: true,
        data: { label: 'Report', flowType: 'data', encrypted: false },
      } as DiagramEdge,
    ])

    expect(renderEdge(loaded)).toContain('stroke-dasharray:2 4')
  })
})
