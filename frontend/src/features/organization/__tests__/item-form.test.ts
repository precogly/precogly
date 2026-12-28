import { describe, expect, it } from 'vitest'
import { itemFormFrom, itemInputFrom } from '../lib/item-form'
import type { PortfolioItem } from '@/features/portfolio/types/portfolio'

const item = {
  id: 2,
  name: 'Wallet',
  type: 1,
  parent: 1,
  owningOrgUnit: 3,
  owner: 9,
  ownerName: '',
  description: '',
  criticality: '',
  lifecycleState: '',
  dataHandled: ['cards'],
  dataClassification: '',
  certifications: [],
  links: [],
} as unknown as PortfolioItem

describe('portfolio item form', () => {
  it('adds with only the fields of the add form', () => {
    const form = { ...itemFormFrom(undefined, 1), name: ' API ', type: 2, owningOrgUnit: 3 }
    expect(itemInputFrom(form)).toEqual({
      name: 'API',
      type: 2,
      parent: 1,
      owningOrgUnit: 3,
      criticality: '',
      lifecycleState: '',
      version: '',
    })
  })

  it('sends the support dates in production, and later when the item has them', () => {
    const typed = {
      ...itemFormFrom(undefined, 1),
      lifecycleState: 'production' as const,
      supportEndsOn: '2031-01-31',
    }
    expect(itemInputFrom(typed)).toMatchObject({
      placedOnMarketOn: null,
      supportEndsOn: '2031-01-31',
    })
    expect(itemInputFrom({ ...typed, lifecycleState: 'development' })).not.toHaveProperty(
      'supportEndsOn'
    )
    const old = { ...item, lifecycleState: 'decommissioned', supportEndsOn: '2025-01-31' }
    const form = itemFormFrom(old as PortfolioItem, 1)
    expect(itemInputFrom(form, old as PortfolioItem)).toMatchObject({
      supportEndsOn: '2025-01-31',
    })
  })

  it('leaves an unchanged owner out', () => {
    expect(itemInputFrom(itemFormFrom(item, 1), item)).not.toHaveProperty('owner')
  })

  it('swaps a person for a typed name', () => {
    const form = {
      ...itemFormFrom(item, 1),
      owner: { kind: 'typed' as const },
      ownerName: 'Platform',
    }
    expect(itemInputFrom(form, item)).toMatchObject({ owner: null, ownerName: 'Platform' })
  })

  it('drops empty rows and never moves the root', () => {
    const root = { ...item, parent: null, type: null }
    const form = {
      ...itemFormFrom(root, 1),
      certifications: [{ standard: ' ' }, { standard: 'ISO 27001', expiry: '' }],
      links: [{ label: 'Docs', url: '' }],
    }
    const input = itemInputFrom(form, root)
    expect(input).not.toHaveProperty('parent')
    expect(input).not.toHaveProperty('type')
    expect(input.certifications).toEqual([{ standard: 'ISO 27001', expiry: null }])
    expect(input.links).toEqual([])
  })
})
