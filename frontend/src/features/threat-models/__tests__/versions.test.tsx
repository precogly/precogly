import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { ChangeGroups } from '../components/versions/ChangeGroups'
import { reverseChanges } from '../components/versions/labels'
import { SignDialog } from '../components/versions/SignDialog'
import type { BeforeSigning, ChangeGroup } from '../types/core'
import { clientFor, threatModel } from './model-fixtures'

// The real dialog renders into a portal, which needs a browser.
vi.mock('@/features/organization/components/FormDialog', () => ({
  FormDialog: ({ title, canSubmit, children }: { title: string; canSubmit: boolean; children: React.ReactNode }) => (
    <form>
      <h2>{title}</h2>
      {children}
      <button disabled={!canSubmit}>Attest</button>
    </form>
  ),
}))

const groups: ChangeGroup[] = [
  {
    group: 'Threats',
    added: [{ refId: 't-9', kind: 'threat', name: 'Refund replay' }],
    removed: [{ refId: 't-2', kind: 'threat', name: 'Legacy webhook spoofing' }],
    changed: [
      { refId: 't-4', kind: 'threat', name: 'Insider reads settings', fields: [{ field: 'severity', before: 'low', after: 'high' }] },
    ],
  },
]

describe('comparing two copies', () => {
  it('lists what was added, removed and changed by kind', () => {
    const page = renderToStaticMarkup(<ChangeGroups groups={groups} />)
    expect(page).toContain('Threats')
    expect(page).toContain('Added </span></span>Refund replay')
    expect(page).toContain('Removed </span></span>Legacy webhook spoofing')
    expect(page).toContain('Changed </span></span>Insider reads settings')
    expect(page).toContain('Show changed fields')
  })

  it('reads a comparison the other way round', () => {
    const [reversed] = reverseChanges(groups)
    expect(reversed.added[0].name).toBe('Legacy webhook spoofing')
    expect(reversed.removed[0].name).toBe('Refund replay')
    expect(reversed.changed[0].fields).toEqual([{ field: 'severity', before: 'high', after: 'low' }])
  })
})

describe('attesting with a threat set aside without a reason', () => {
  it('says why it is blocked, names the threat and keeps the button off', () => {
    const before: BeforeSigning = {
      nextNumber: 4,
      needsApproval: false,
      lastVersion: null,
      changes: [],
      checks: [
        {
          kind: 'no-rationale',
          effect: 'blocks',
          count: 1,
          message: '1 threat is set aside without a reason',
          threats: [{ id: 1, displayNumber: 'T12', name: 'Card network outage' }],
          controls: [],
        },
      ],
      setAside: [],
    }
    const client = clientFor(threatModel())
    client.setQueryData(['threat-models', '7', 'before-signing'], before)
    const dialog = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SignDialog threatModel={threatModel()} needsApproval={false} onClose={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>
    )
    expect(dialog).toContain('Attest as v4')
    expect(dialog).toContain('1 threat is set aside without a reason')
    expect(dialog).toContain('href="/threat-models/7/threats/T12"')
    expect(dialog).toContain('<button disabled="">Attest</button>')
  })
})
