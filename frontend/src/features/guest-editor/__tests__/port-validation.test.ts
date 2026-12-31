import { describe, it, expect } from 'vitest'
import { parsePortInput, PORT_RANGE_ERROR } from '../lib/port-validation'

describe('parsePortInput', () => {
  it('clears the port when the field is empty', () => {
    expect(parsePortInput('')).toEqual({ port: undefined, error: null })
    expect(parsePortInput('   ')).toEqual({ port: undefined, error: null })
  })

  it('accepts whole numbers within 0–65535', () => {
    expect(parsePortInput('0')).toEqual({ port: 0, error: null })
    expect(parsePortInput('443')).toEqual({ port: 443, error: null })
    expect(parsePortInput('65535')).toEqual({ port: 65535, error: null })
    expect(parsePortInput(' 8080 ')).toEqual({ port: 8080, error: null })
  })

  it('rejects values above 65535 and negative values', () => {
    expect(parsePortInput('65536')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
    expect(parsePortInput('99999')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
    expect(parsePortInput('-5')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
    expect(parsePortInput('99999999999999999999')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
  })

  it('rejects decimals and non-numeric text', () => {
    expect(parsePortInput('80.5')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
    expect(parsePortInput('1e3')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
    expect(parsePortInput('abc')).toEqual({ port: undefined, error: PORT_RANGE_ERROR })
  })
})
