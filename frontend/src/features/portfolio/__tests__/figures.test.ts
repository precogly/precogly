import { describe, expect, it } from 'vitest'
import { rollUpLabel, scopeTotals, scopeWaiting, signOffLabel } from '../lib/figures'
import { notesSince } from '../lib/history'
import { itemsInScope, portfolioLink, scopeFromUrl } from '../lib/scope'
import type { Figures, ItemFigures, PortfolioFigures } from '../types/figures'
import type { SignOff } from '../types/sign-off'

const controls = (total: number, verified: number): Figures => ({
  threats: null,
  requirements: null,
  controls: { total, verified, failing: 0, notChecked: total - verified },
})

const item = (own: Figures, total: Figures): ItemFigures => ({
  own,
  total,
  hasOwnWork: true,
  childrenWithWork: 0,
  mainThreatModel: null,
})

const figures: PortfolioFigures = {
  items: {
    '1': item(controls(1, 1), controls(8, 4)),
    '2': item(controls(2, 1), controls(7, 3)),
    '3': item(controls(5, 2), controls(5, 2)),
  },
  waitingForMe: { threatModels: [2, 3, 9], evidence: [3], changes: [], riskAssessments: [9] },
}

const orgUnits = [
  { id: 1, name: 'Bank', parent: null },
  { id: 2, name: 'Cards', parent: 1 },
]
const items = [
  { id: 1, name: 'Bank', parent: null, owningOrgUnit: 1 },
  { id: 2, name: 'Cards', parent: 1, owningOrgUnit: 2 },
  { id: 3, name: 'Authorization', parent: 2, owningOrgUnit: 1 },
]

describe('card totals', () => {
  it('adds up each item of the scope once, by its own figures', () => {
    const scoped = itemsInScope(items, orgUnits, { orgUnit: 2, includesChildren: true })
    const ids = scoped.map((row) => row.id)
    expect(scopeTotals(figures, ids).controls).toEqual({
      total: 7,
      verified: 3,
      failing: 0,
      notChecked: 4,
    })
  })

  it('has no figure for an area nobody in the scope may read', () => {
    expect(scopeTotals(figures, [1, 2, 3]).threats).toBeNull()
  })

  it('counts only what waits on items in the scope', () => {
    expect(scopeWaiting(figures.waitingForMe, [2, 3])).toEqual({
      count: 3,
      detail: '2 threat models · 1 evidence',
    })
  })
})

describe('labels', () => {
  it('marks rows that include figures from below', () => {
    expect(rollUpLabel({ hasOwnWork: false, childrenWithWork: 2 })).toBe('roll-up')
    expect(rollUpLabel({ hasOwnWork: true, childrenWithWork: 1 })).toBe('incl. 1 child')
    expect(rollUpLabel({ hasOwnWork: true, childrenWithWork: 0 })).toBe('')
  })

  it('says where the main threat model stands', () => {
    const signOff: SignOff = {
      state: 'draft',
      changedSince: false,
      changesSince: 0,
      lastVersion: null,
      waitingVersion: null,
      lastReview: null,
    }
    const lastVersion = {
      id: 1,
      number: 4,
      state: 'approved' as const,
      signedAt: null,
      signedBy: null,
      submittedAt: null,
      submittedBy: null,
    }
    expect(signOffLabel(signOff)).toBe('Draft')
    expect(signOffLabel({ ...signOff, state: 'approved', lastVersion })).toBe('Approved v4')
    expect(
      signOffLabel({ ...signOff, state: 'approved', changedSince: true, lastVersion })
    ).toBe('Approved, changed since')
  })

  it('counts the changes each note covers since the last signed version', () => {
    const entry = (id: number, kind: 'change' | 'note') => ({
      id,
      kind,
      summary: '',
      actor: null,
      client: '',
      createdAt: '2026-12-11T00:00:00Z',
    })
    const log = [entry(7, 'change'), entry(6, 'note'), entry(5, 'change'), entry(4, 'change'),
      entry(3, 'note'), entry(2, 'change'), entry(1, 'change')]
    expect(notesSince(log, 1).map((row) => [row.note.id, row.changes])).toEqual([
      [6, 2],
      [3, 1],
    ])
  })
})

describe('the portfolio link', () => {
  it('carries the scope and the search, and reads back', () => {
    const link = portfolioLink('pay', { orgUnit: 4, includesChildren: false })
    expect(link).toBe('/?q=pay&scope=4&subOrgUnits=false')
    expect(scopeFromUrl(new URLSearchParams(link.slice(2)))).toEqual({
      orgUnit: 4,
      includesChildren: false,
    })
    expect(scopeFromUrl(new URLSearchParams(''))).toBeUndefined()
  })
})
