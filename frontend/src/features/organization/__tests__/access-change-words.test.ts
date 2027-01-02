import { describe, expect, it } from 'vitest'
import { accessChangeWords } from '../lib/access-change-words'
import type { AccessChange } from '../types/organization'

const words = (kind: string, values: Partial<AccessChange>) =>
  accessChangeWords({
    id: 1,
    kind,
    changedBy: null,
    person: { id: 2, name: 'L. Park', email: 'park@harbour.test' },
    orgUnit: 3,
    orgUnitName: 'Cards',
    portfolioItem: 4,
    portfolioItemName: 'Card authorization',
    before: null,
    after: null,
    createdAt: '2026-12-26T10:00:00Z',
    ...values,
  })

const engineer = { threatModelsLevel: 2, riskAssessmentsLevel: 0, verificationsLevel: 2 }
const custom = { threatModelsLevel: 3, riskAssessmentsLevel: 0, verificationsLevel: 1 }

describe('access change words', () => {
  it('says what was set on an item, and what was removed', () => {
    const asvs = { name: 'ASVS 5.0' }
    expect(words('item-libraries', { after: asvs })).toBe('set ASVS 5.0 on Card authorization')
    expect(words('item-libraries', { before: asvs })).toBe(
      'removed ASVS 5.0 from Card authorization'
    )
    expect(words('item-libraries', { before: asvs, after: { name: 'ASVS 6.0' } })).toBe(
      'changed ASVS 5.0 on Card authorization to ASVS 6.0'
    )
  })

  it('says who became an OU admin, and what was shared', () => {
    expect(
      words('membership', { before: engineer, after: { ...engineer, isOrgUnitAdmin: true } })
    ).toBe('changed L. Park in Cards from Engineer to Engineer and OU admin')
    expect(words('person-access', { after: engineer })).toBe(
      'shared Card authorization with L. Park as Engineer'
    )
  })

  it('names the preset, or the levels when none matches', () => {
    expect(words('membership', { after: engineer })).toBe('added L. Park to Cards as Engineer')
    expect(words('membership', { before: engineer, after: custom })).toBe(
      'changed L. Park in Cards from Engineer to custom (Threat Models: Approve, Risk Assessments: Invisible, Verifications: Read)'
    )
    expect(words('membership', { before: engineer })).toBe('removed L. Park from Cards')
    expect(words('membership', { before: { isActive: true }, after: { isActive: false } })).toBe(
      'deactivated L. Park'
    )
  })

  it('tells access given from access removed', () => {
    expect(words('org-unit-access', { after: { access: true } })).toBe(
      'gave Cards access to Card authorization'
    )
    expect(words('org-unit-access', { before: { access: true } })).toBe(
      'removed the access of Cards to Card authorization'
    )
  })

  it('keeps the names of what was deleted', () => {
    const gone = { portfolioItem: null, portfolioItemName: null }
    expect(
      words('portfolio-item', { ...gone, before: { name: 'Gateway', threatModels: ['Refunds'] } })
    ).toBe('deleted the portfolio item Gateway, and with it 1 threat model: Refunds')
    expect(
      words('portfolio-item', {
        ...gone,
        before: { name: 'Gateway', threatModels: ['Refunds'], signedVersions: 2, controls: 3 },
      })
    ).toBe(
      'deleted the portfolio item Gateway, and with it 1 threat model: Refunds, with 2 signed versions; 3 controls'
    )
    expect(
      words('org-unit', {
        before: {
          name: 'Retail',
          orgUnits: ['Cards'],
          members: ['L. Park'],
          items: ['Payments'],
          movedTo: 'Harbour Bank',
        },
      })
    ).toBe(
      'deleted the OU Retail, with Cards below it, removed L. Park from it, moved Payments to Harbour Bank'
    )
    expect(words('threat-model', { ...gone, before: { name: 'Checkout flow' } })).toBe(
      'deleted the threat model Checkout flow of a deleted item'
    )
    expect(words('control', { before: { name: 'C7 Rate limiting' } })).toBe(
      'deleted the control C7 Rate limiting of Card authorization'
    )
  })

  it('uses the labels of the settings page', () => {
    expect(
      words('organization-setting', {
        before: { secondApprover: 'off', riskAssessmentsEnabled: true },
        after: { secondApprover: 'strict', riskAssessmentsEnabled: false },
      })
    ).toBe('set Second approver to "Strict" and turned risk assessments off')
    expect(words('organization-setting', { after: { email: null } })).toBe(
      'removed the mail server'
    )
  })
})
