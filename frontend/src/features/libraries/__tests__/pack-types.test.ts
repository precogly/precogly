import { describe, expect, it } from 'vitest'

import { byPackType, packLabel } from '../lib/pack-types'
import type { PackContentSummary } from '../types/packs'

function label(counts: Partial<PackContentSummary>): string {
  return packLabel({
    components: 0,
    threats: 0,
    countermeasures: 0,
    templates: 0,
    frameworks: 0,
    requirements: 0,
    taxonomies: 0,
    taxonomyEntries: 0,
    ...counts,
  })
}

describe('packLabel', () => {
  it.each([
    [{ components: 45, templates: 4 }, 'Components only'],
    [{ components: 41, threats: 171, countermeasures: 188 }, 'Components, threats and controls'],
    [{ threats: 3, countermeasures: 1 }, 'Threats and controls'],
    [{ templates: 2 }, 'Diagram templates only'],
    [{ frameworks: 3, requirements: 278 }, '3 requirement sets, 278 requirements'],
    [{ taxonomies: 1, taxonomyEntries: 116 }, '1 taxonomy, 116 entries'],
    [{}, ''],
  ])('%j is "%s"', (counts, expected) => {
    expect(label(counts)).toBe(expected)
  })
})

describe('byPackType', () => {
  it('keeps the order of the page and leaves out an empty list', () => {
    const lists = byPackType(['taxonomy', 'components', 'taxonomy'], (type) => type)
    expect(lists.map((list) => [list.heading, list.packs.length])).toEqual([
      ['Components', 1],
      ['Taxonomies', 2],
    ])
  })
})
