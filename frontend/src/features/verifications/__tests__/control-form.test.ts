import { describe, expect, it } from 'vitest'
import {
  controlInput,
  countControlDetails,
  formValues,
  usedByText,
} from '../components/controls/control-form'
import { losesProof, statusChoices, statusWhenKept } from '../components/controls/control-status'
import { makeControl } from './control-fixtures'

const usedOn = (threat: number, displayNumber: string, threatModelName: string) => ({
  link: threat,
  threat,
  displayNumber,
  name: 'Tampering',
  threatModel: threatModelName.length,
  threatModelName,
})

describe('the control form', () => {
  it('sends back what it was filled with', () => {
    const control = makeControl({
      implementedByParties: ['Payments', 'Acme'],
      effectiveness: 0.8,
      ownerName: 'Platform team',
    })
    expect(controlInput(formValues(control))).toMatchObject({
      name: control.name,
      implementedByParties: ['Payments', 'Acme'],
      effectiveness: 0.8,
      ownerName: 'Platform team',
    })
  })

  it('counts what is filled in under More details', () => {
    expect(countControlDetails(formValues())).toBe(0)
    expect(countControlDetails(formValues(makeControl({ owner: 4, effectiveness: 0 })))).toBe(2)
  })

  it('names the other threats a change shows on', () => {
    const mitigates = [usedOn(1, 'T1', 'Web'), usedOn(2, 'T2', 'Web'), usedOn(3, 'T1', 'Refunds')]
    expect(usedByText(mitigates, 1)).toBe('T2 in "Web"; T1 in "Refunds"')
    expect(usedByText(mitigates.slice(0, 1), 1)).toBe('')
    expect(usedByText(mitigates.slice(0, 2))).toBe('T1, T2 in "Web"')
  })
})

describe('changing the status', () => {
  it('offers four, and the one a file brought in', () => {
    const four = ['proposed', 'approved', 'in-progress', 'implemented']
    expect(statusChoices('proposed').map(({ value }) => value)).toEqual(four)
    expect(statusChoices('recommended').map(({ value }) => value)).toEqual(['recommended', ...four])
  })

  it('keeps a deleted control as Decommissioned only if it was in place', () => {
    expect(statusWhenKept('implemented')).toBe('decommissioned')
    expect(statusWhenKept('in-progress')).toBe('rejected')
  })

  it('warns only when a verified control stops being implemented', () => {
    const verified = makeControl({ status: 'implemented', verification: 'verified' })
    expect(losesProof(verified, 'planned')).toBe(true)
    expect(losesProof(verified, 'implemented')).toBe(false)
    expect(losesProof(makeControl({ verification: 'not-checked' }), 'planned')).toBe(false)
  })
})
