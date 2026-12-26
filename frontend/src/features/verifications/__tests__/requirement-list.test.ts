import { describe, expect, it } from 'vitest'
import {
  filterChips,
  filterRequirements,
  groupRequirements,
  itemShowing,
  itemSummaries,
  readFilters,
  writeFilters,
} from '../components/requirements/requirement-list'
import type { Requirement, RequirementStatus } from '../types/requirement'

const requirement = (
  id: number,
  values: Partial<Requirement>,
  ...statuses: Array<[number, RequirementStatus]>
): Requirement =>
  ({
    id,
    source: 'written',
    framework: null,
    frameworkName: '',
    closedAt: null,
    statuses: statuses.map(([portfolioItem, status]) => ({
      portfolioItem,
      itemName: portfolioItem === 2 ? 'Wallet API' : 'Mobile app',
      status,
      optedOut: false,
    })),
    ...values,
  }) as Requirement

const pci = { source: 'framework' as const, framework: 7, frameworkName: 'PCI DSS' }
const rows = [
  requirement(1, pci, [2, 'met'], [3, 'met']),
  requirement(2, pci, [2, 'met'], [3, 'no-control']),
  requirement(3, { source: 'threat' }, [2, 'failing']),
  requirement(4, { closedAt: '2027-01-01' }, [2, 'not-applicable']),
]
const ids = (found: Requirement[]) => found.map((row) => row.id)
const filtered = (query: string) =>
  ids(filterRequirements(rows, readFilters(new URLSearchParams(query))))

describe('requirement filters', () => {
  it('reads them from the URL', () => {
    expect(filtered('')).toEqual([1, 2, 3])
    expect(filtered('gaps=1')).toEqual([2, 3])
    expect(filtered('source=threat')).toEqual([3])
    expect(filtered('framework=7&gaps=1')).toEqual([2])
    expect(filtered('closed=1')).toEqual([1, 2, 3, 4])
    expect(filtered('source=nonsense')).toEqual([1, 2, 3])
  })

  it('writes them and keeps other parameters', () => {
    const params = writeFilters(new URLSearchParams('scope=4&source=threat'), {
      source: null,
      frameworkId: 7,
      includeChildren: false,
    })
    expect(params.toString()).toBe('scope=4&framework=7&children=0')
  })
})

describe('counting and grouping', () => {
  it('counts the chips without closed requirements', () => {
    const counts = filterChips(rows, false).map((chip) => `${chip.label} ${chip.count}`)
    expect(counts).toEqual(['All 3', 'Threats 1', 'Tests 0', 'Written 0', 'PCI DSS 2'])
  })

  it('groups by source, then framework, with gaps first', () => {
    expect(
      groupRequirements(rows).map((group) => [group.label, ids(group.requirements)])
    ).toEqual([
      ['Threats', [3]],
      ['Written', [4]],
      ['PCI DSS', [2, 1]],
    ])
  })

  it('counts statuses per item, leaving closed ones out', () => {
    expect(itemSummaries(rows).map((item) => `${item.name}: ${item.summary}`)).toEqual([
      'Mobile app: 1 met · 1 no control',
      'Wallet API: 2 met · 1 failing',
    ])
  })

  it('opens a requirement of an item below on that item', () => {
    const item = { id: 2, path: [{ id: 1 }] }
    expect(itemShowing(requirement(1, { portfolioItem: 1 }), item)).toBe(2)
    expect(itemShowing(requirement(1, { portfolioItem: null }), item)).toBe(2)
    expect(itemShowing(requirement(1, { portfolioItem: 5 }), item)).toBe(5)
  })
})
