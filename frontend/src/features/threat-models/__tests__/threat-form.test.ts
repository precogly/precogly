import { describe, expect, it } from 'vitest'
import {
  NEW_THREAT,
  countDetails,
  inputOf,
  lacksRationale,
  severityFrom,
  valuesOf,
} from '../components/analysis/threat-form'
import { makeTarget, makeThreat } from './threat-fixtures'

describe('severityFrom', () => {
  it('uses the bands of the server', () => {
    const at = (score: [number, number]) => severityFrom(...score)
    expect(at([1, 2])).toBe('negligible')
    expect(at([1, 3])).toBe('low')
    expect(at([2, 3])).toBe('low')
    expect(at([2, 4])).toBe('medium')
    expect(at([3, 4])).toBe('medium')
    expect(at([3, 5])).toBe('high')
    expect(at([4, 5])).toBe('critical')
    expect(at([5, 5])).toBe('critical')
  })

  it('leaves the severity free until both are set', () => {
    expect(severityFrom(5, null)).toBeNull()
    expect(severityFrom(null, 5)).toBeNull()
  })
})

describe('inputOf', () => {
  const threat = makeThreat(7, { targets: [makeTarget('component', 7)], actorPersona: 3 })
  const before = valuesOf(threat)

  it('sends everything for a new threat, tidied', () => {
    const input = inputOf({
      ...NEW_THREAT,
      name: '  Replay ',
      wholeSystem: true,
      targets: [{ type: 'component', id: 7 }],
      vulnerabilities: [{ vulnerabilityId: ' ', description: '', severity: '', url: '' }],
    })
    expect(input).toMatchObject({ name: 'Replay', wholeSystem: true, targets: [], vulnerabilities: [] })
  })

  it('sends only what changed in an edit', () => {
    expect(inputOf(before, before)).toEqual({})
    expect(inputOf({ ...before, name: 'New name' }, before)).toEqual({ name: 'New name' })
  })

  it('sends both parts of the place and of the attacker together', () => {
    expect(inputOf({ ...before, wholeSystem: true }, before)).toEqual({ wholeSystem: true, targets: [] })
    expect(inputOf({ ...before, actorPersona: null, threatActorText: 'A bot' }, before)).toEqual({
      actorPersona: null,
      threatActorText: 'A bot',
    })
  })

  it('drops the reason of a threat that is open again', () => {
    const accepted = { ...before, triageStatus: 'accept' as const, decisionRationale: 'Low value' }
    expect(inputOf({ ...accepted, triageStatus: 'open' }, accepted)).toEqual({
      triageStatus: 'open',
      decisionRationale: '',
    })
  })
})

it('asks a reason only for a threat that is set aside', () => {
  expect(lacksRationale({ triageStatus: 'accept', decisionRationale: ' ' })).toBe(true)
  expect(lacksRationale({ triageStatus: 'accept', decisionRationale: 'Low value' })).toBe(false)
  expect(lacksRationale({ triageStatus: 'mitigate', decisionRationale: '' })).toBe(false)
})

it('counts the details that are filled in', () => {
  expect(countDetails(NEW_THREAT)).toBe(0)
  expect(countDetails({ ...NEW_THREAT, likelihood: 3, threatActorText: 'A bot', dataAtStake: [1, 2] })).toBe(3)
})
