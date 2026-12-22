import { describe, expect, it } from 'vitest'
import { addTypedKey, isSecretWord } from '../components/terrain-view/secret-word'

const typing = (keys: string) => [...keys].reduce(addTypedKey, '')

describe('secret word', () => {
  it('is recognized in any case, also after other letters', () => {
    expect(isSecretWord(typing('castle'))).toBe(true)
    expect(isSecretWord(typing('CASTLE'))).toBe(true)
    expect(isSecretWord(typing('cascastle'))).toBe(true)
  })

  it('is not recognized when incomplete, mistyped or followed by more', () => {
    expect(isSecretWord(typing('castl'))).toBe(false)
    expect(isSecretWord(typing('casttle'))).toBe(false)
    expect(isSecretWord(typing('castles'))).toBe(false)
  })
})
