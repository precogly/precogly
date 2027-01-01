import { describe, expect, it } from 'vitest'
import { canSaveReference, referenceLabel, subjectQuery, syncText } from '../lib/reference-text'

const empty = { relation: 'related' as const, source: '', externalId: '', url: '' }

describe('an external reference', () => {
  it('is named by its source and ID, or else by its link', () => {
    expect(referenceLabel({ ...empty, source: 'jira-acme', externalId: 'SEC-1' })).toBe(
      'jira-acme SEC-1'
    )
    expect(referenceLabel({ ...empty, url: 'https://x.example' })).toBe('https://x.example')
  })

  it('needs an ID with a source, or for a related one only a link', () => {
    expect(canSaveReference(empty)).toBe(false)
    expect(canSaveReference({ ...empty, url: 'https://x.example' })).toBe(true)
    expect(canSaveReference({ ...empty, externalId: '1' })).toBe(false)
    expect(canSaveReference({ ...empty, externalId: '1', source: 'cmdb' })).toBe(true)
    expect(canSaveReference({ ...empty, relation: 'same-as', url: 'https://x.example' })).toBe(false)
  })

  it('shows what the syncing tool wrote', () => {
    const day = () => 'Dec 1, 2026'
    expect(syncText({ externalVersion: '3', lastSyncedAt: '2026-12-01' }, day)).toBe(
      'version 3 · synced Dec 1, 2026'
    )
    expect(syncText({ externalVersion: '', lastSyncedAt: null }, day)).toBe('')
  })

  it('asks the API in snake_case', () => {
    expect(subjectQuery({ portfolioItem: 3 })).toBe('portfolio_item=3')
    expect(subjectQuery({ control: 4 })).toBe('control=4')
  })
})
