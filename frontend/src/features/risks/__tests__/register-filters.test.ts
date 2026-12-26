import { describe, expect, it } from 'vitest'
import {
  exportPath,
  filterRisks,
  readFilters,
  readLinkScope,
  registerLink,
  writeFilters,
} from '../lib/register-filters'
import type { Risk } from '../types/risk'

const risk = (id: number, values: Partial<Risk>) =>
  ({
    id,
    owner: null,
    ownerName: '',
    aboveTarget: false,
    residual: { level: 'medium' },
    ...values,
  }) as Risk

describe('Risk Register filters in the address', () => {
  it('survive a copied link, with the scope', () => {
    const filters = { owner: 'me', residual: 'high', aboveTarget: true } as const
    const url = new URL(
      registerLink(filters, { orgUnit: 3, includesChildren: false }),
      'http://localhost'
    )
    expect(readFilters(url.searchParams)).toEqual(filters)
    expect(readLinkScope(url.searchParams)).toEqual({ orgUnit: 3, includesChildren: false })
  })

  it('are removed when cleared, and unknown values are ignored', () => {
    const params = new URLSearchParams('residual=huge&owner=me')
    expect(readFilters(params).residual).toBe('')
    expect(writeFilters(params, { owner: '', residual: '', aboveTarget: false }).toString()).toBe('')
    expect(readLinkScope(params)).toBeNull()
  })

  it('go to the CSV export under the names the server reads', () => {
    expect(exportPath(
        { owner: 'me', residual: 'high', aboveTarget: true },
        { orgUnit: 3, includesChildren: false }
      )).toBe(
      '/risks/export/?owner=me&residual=high&above_target=true&scope=3&sub_ous=false'
    )
  })

  it('narrow the list as the server would', () => {
    const risks = [
      risk(1, { owner: 7, aboveTarget: true }),
      risk(2, { ownerName: 'COO' }),
      risk(3, { owner: 8, residual: { level: 'high' } as Risk['residual'] }),
    ]
    const shown = (query: string) =>
      filterRisks(risks, readFilters(new URLSearchParams(query)), 7).map((row) => row.id)
    expect(shown('owner=me')).toEqual([1])
    expect(shown('owner=coo')).toEqual([2])
    expect(shown('residual=high')).toEqual([3])
    expect(shown('above_target=true')).toEqual([1])
  })
})
