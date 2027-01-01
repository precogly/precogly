import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CanvasLegendList } from '../components/CanvasLegend'
import { DFDNotationProvider } from '../context/DFDNotationContext'
import type { DFDNotationStyle } from '../types/notation'

function renderLegend(notationStyle: DFDNotationStyle) {
  return renderToStaticMarkup(
    <DFDNotationProvider notationStyle={notationStyle}>
      <CanvasLegendList />
    </DFDNotationProvider>
  )
}

describe('CanvasLegendList', () => {
  it('draws a process as a circle in Yourdon', () => {
    expect(renderLegend('yourdon')).toContain('rounded-full border-2 border-blue-200')
  })

  it('draws a process as a rectangle in DFD3', () => {
    expect(renderLegend('dfd3')).toContain('h-4 w-7 rounded border-2 border-blue-200')
  })

  it('lists active threats', () => {
    expect(renderLegend('yourdon')).toContain('Active threats')
  })
})