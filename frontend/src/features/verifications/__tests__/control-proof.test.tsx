import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { ControlFacts } from '../components/controls/ControlFacts'
import { ControlProof } from '../components/controls/ControlProof'
import type { Control } from '../types/control'
import { makeControl } from './control-fixtures'

function drawerContent(control: Control): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ControlFacts control={control} viewedItemId={3} />
        <ControlProof control={control} canWrite={false} canApprove={false} />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('a control without proof rights', () => {
  it('shows the summary but no evidence, activity or edit buttons', () => {
    const markup = drawerContent(makeControl({ externalTicketUrl: 'javascript:alert(1)' }))
    expect(markup).toContain('Card authorization')
    expect(markup).toContain('visible to people with access to Verifications')
    expect(markup).not.toContain('Activity</h3>')
    expect(markup).not.toContain('Add evidence')
    expect(markup).not.toContain('javascript:')
  })

  it('shows evidence and activity with proof rights, without a way to add them', () => {
    const markup = drawerContent(makeControl({ canSeeProof: true }))
    expect(markup).toContain('Evidence</h3>')
    expect(markup).toContain('Activity</h3>')
    expect(markup).not.toContain('Add evidence')
    expect(markup).not.toContain('<textarea')
  })
})
