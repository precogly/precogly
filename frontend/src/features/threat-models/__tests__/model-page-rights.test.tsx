import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { ThreatModelDetail } from '../pages/ThreatModelDetail'
import { AssumptionsEditor } from '../components/workspace/AssumptionsEditor'
import { UseCasesCard } from '../components/workspace/UseCasesCard'
import { clientFor, threatModel } from './model-fixtures'

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({ organization: { threatModelSignoff: 'team-attests' } }),
}))
vi.mock('@/components/shared/ReadOnlyDFDViewer', () => ({ ReadOnlyDFDViewer: () => null }))
vi.mock('@/features/reports/ReportView', () => ({ ReportView: () => null }))
vi.mock('../components/analysis/ThreatAnalysisTab', () => ({ ThreatAnalysisTab: () => null }))
vi.mock('../components/versions/VersionPage', () => ({ VersionPage: () => null }))

function render(client: QueryClient, element: ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/threat-models/7/overview']}>
        <Routes>
          <Route path="/threat-models/:id/:tab?/:view?" element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function renderPage(model = threatModel()) {
  return render(clientFor(model), <ThreatModelDetail />)
}

const EDIT_CONTROLS = ['Attest as v1', 'New diagram', '>Note<']

describe('who can change a threat model', () => {
  it('gives a writer the note, attest and diagram buttons', () => {
    const page = renderPage()
    for (const control of EDIT_CONTROLS) expect(page.replace(/<svg.*?<\/svg>/g, '')).toContain(control)
  })

  it('gives a reader none of them', () => {
    const page = renderPage(threatModel({ myLevel: 'read' })).replace(/<svg.*?<\/svg>/g, '')
    expect(page).toContain('Checkout flow')
    for (const control of EDIT_CONTROLS) expect(page).not.toContain(control)
    expect(page).not.toContain('Retired')
  })

  it('shows a retired model read-only, with Bring back', () => {
    const page = renderPage(threatModel({ retiredAt: '2026-11-02T10:00:00Z' })).replace(
      /<svg.*?<\/svg>/g,
      ''
    )
    expect(page).toContain('Retired')
    expect(page).toContain('Bring back')
    for (const control of EDIT_CONTROLS) expect(page).not.toContain(control)
  })

  it('leaves a reader nothing to press on use cases and assumptions', () => {
    const client = clientFor(threatModel({ myLevel: 'read' }))
    client.setQueryData(['threat-model-use-cases', '7'], [
      { id: 1, name: 'Pay by card', description: '', flowData: null, abuseCaseCount: 0, components: [], flows: [], businessObjectives: [] },
    ])
    client.setQueryData(['threat-model-assumptions', '7', 'all'], [
      { id: 1, description: 'Traffic is encrypted', validity: 'unverified', ownerName: '', ownerEmail: null },
    ])
    const lists = render(
      client,
      <>
        <UseCasesCard threatModelId="7" canEdit={false} />
        <AssumptionsEditor threatModelId="7" blueprintId={null} portfolioItemId={3} canEdit={false} />
      </>
    )
    expect(lists).toContain('Pay by card')
    expect(lists).toContain('Traffic is encrypted')
    expect(lists).not.toContain('<button')
  })
})
