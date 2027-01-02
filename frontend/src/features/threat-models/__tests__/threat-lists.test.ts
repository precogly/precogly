import { describe, expect, it } from 'vitest'
import { controlFor, linkableControls, satisfiesText } from '../components/analysis/controls-for-threat'
import { countSuggested, rankedRows, searchRows, suggestedRows } from '../components/analysis/library-threats'
import { placesOf, sortThreats, visibleThreats } from '../components/analysis/threat-table'
import type { LibraryCountermeasure, Suggestions } from '../types/threat'
import { makeControl, makeLibraryThreat, makeTarget, makeThreat } from './threat-fixtures'

const injection = makeLibraryThreat(1, 'Injection')
const replay = makeLibraryThreat(2, 'Replay')
const suggestions: Suggestions = {
  total: 3,
  targets: [
    {
      type: 'component',
      id: 7,
      threats: [
        { severity: '', threat: replay },
        { severity: 'high', threat: injection },
      ],
    },
    { type: 'flow', id: 7, threats: [{ severity: 'low', threat: replay }] },
  ],
}

describe('threats from the library', () => {
  it('lists the suggestions of a place, the worst first', () => {
    const rows = suggestedRows(suggestions, [{ type: 'component', id: 7 }])
    expect(rows.map(({ threat }) => threat.name)).toEqual(['Injection', 'Replay'])
  })

  it('counts them for a place, or for the whole model', () => {
    expect(countSuggested(suggestions, [{ type: 'flow', id: 7 }])).toBe(1)
    expect(countSuggested(suggestions, [])).toBe(3)
    expect(countSuggested(undefined, [])).toBe(0)
  })

  it('keeps the place and severity of a search result that is suggested', () => {
    const suggested = suggestedRows(suggestions, [{ type: 'component', id: 7 }])
    const rows = searchRows([injection, makeLibraryThreat(9, 'Other')], suggested)
    expect(rows).toEqual([
      { threat: injection, severity: 'high', target: { type: 'component', id: 7 } },
      { threat: makeLibraryThreat(9, 'Other'), severity: '', target: null },
    ])
  })

  it('follows the order of the AI and drops what it made up', () => {
    const suggested = suggestedRows(suggestions, [{ type: 'component', id: 7 }])
    const ranking = [99, 2, 1].map((threatLibrary) => ({ threatLibrary, rationale: `why ${threatLibrary}` }))
    const rows = rankedRows(ranking as Parameters<typeof rankedRows>[0], suggested)
    expect(rows.map(({ rationale }) => rationale)).toEqual(['why 2', 'why 1'])
  })
})

describe('controls for a threat', () => {
  it('leaves out linked controls and puts suggested ones first', () => {
    const controls = [makeControl(1), makeControl(2), makeControl(3), makeControl(4, { status: 'rejected' })]
    const suggested = [{ existingControl: { id: 3 } }] as Parameters<typeof linkableControls>[2]
    expect(linkableControls(controls, [1], suggested, '').map(({ control }) => control.id)).toEqual([3, 2])
    expect(linkableControls(controls, [1], suggested, 'c2 checkout').map(({ control }) => control.id)).toEqual([2])
  })

  it('finds the control the item has for a countermeasure, one that stands first', () => {
    const countermeasure = { key: 'pack/tls', satisfies: [] } as unknown as LibraryCountermeasure
    const stopped = makeControl(1, { countermeasureKey: 'pack/tls', status: 'rejected' })
    const standing = makeControl(2, { countermeasureKey: 'pack/tls' })
    expect(controlFor(countermeasure, [stopped, standing])).toBe(standing)
    expect(controlFor(countermeasure, [stopped])).toBe(stopped)
    expect(controlFor(countermeasure, [])).toBeNull()
    expect(satisfiesText(countermeasure)).toBe('')
  })
})

describe('the table of threats', () => {
  const low = makeThreat(1, { shownSeverity: 'low', name: 'Replay' })
  const critical = makeThreat(2, { shownSeverity: 'critical', targets: [makeTarget('component', 7, 'API')] })
  const unrated = makeThreat(3, { wholeSystem: true })
  const threats = [low, critical, unrated]

  it('sorts the worst first, and keeps T-number order otherwise', () => {
    const numbers = (by: 'severity' | 'number', descending: boolean) =>
      sortThreats(threats, { by, descending }).map(({ number }) => number)
    expect(numbers('severity', true)).toEqual([2, 1, 3])
    expect(numbers('number', false)).toEqual([1, 2, 3])
  })

  it('finds threats by number, name and place', () => {
    expect(visibleThreats(threats, 'T2')).toEqual([critical])
    expect(visibleThreats(threats, 'replay')).toEqual([low])
    expect(visibleThreats(threats, 'api')).toEqual([critical])
    expect(placesOf(unrated)).toBe('Whole system')
  })
})
