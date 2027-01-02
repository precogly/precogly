import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { AuthorizedApplicationsSettings } from '../pages/AuthorizedApplicationsSettings'

const answer = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('../api/consent', () => ({
  useAuthorizedApplications: () => ({ data: answer.data, isLoading: false, isError: false }),
  useRevokeApplication: () => ({ mutate: () => {}, isPending: false }),
}))

const text = () =>
  renderToStaticMarkup(<AuthorizedApplicationsSettings />)
    .replace(/<[^>]*>/g, '|')
    .replace(/\|+/g, '|')

describe('Authorized applications', () => {
  it('says so when there are none', () => {
    answer.data = []
    expect(text()).toContain('|No MCP clients have access to your account.|')
  })

  it('lists them', () => {
    const application = { scopes: [], registeredAt: '2026-11-15T12:00:00Z' }
    answer.data = [
      { ...application, id: 1, name: 'Claude Code', runsLocally: true },
      { ...application, id: 2, name: 'R&D bot', runsLocally: false, redirectHost: 'bot.example' },
    ]
    expect(text()).toContain('|You have granted 2 applications access to your account.|')
    expect(text()).toContain('|Claude Code|Runs on this computer · Added Nov 15, 2026|')
    expect(text()).toContain('|R&amp;D bot|Returns to bot.example · Added Nov 15, 2026|')
  })
})
