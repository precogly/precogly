import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n, { browserLanguage, currentLanguage, resources } from '..'

/** "authorizedApps.title" for every text in a file. */
function keysOf(texts: object, prefix = ''): string[] {
  return Object.entries(texts).flatMap(([key, value]) =>
    typeof value === 'string' ? [prefix + key] : keysOf(value, `${prefix}${key}.`)
  )
}

describe('the words on screen', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('are there without waiting', () => {
    expect(currentLanguage()).toBe('en')
    expect(i18n.t('cancel')).toBe('Cancel')
  })

  it.each(Object.entries(resources.en))('has a text for every key of %s', (namespace, texts) => {
    for (const key of keysOf(texts)) {
      expect(i18n.getResource('en', namespace, key), key).toMatch(/\S/)
    }
  })

  it('counts', () => {
    const t = i18n.getFixedT(null, 'oauth')
    expect(t('authorizedApps.grantedCount', { count: 1 })).toBe(
      'You have granted 1 application access to your account.'
    )
    expect(t('authorizedApps.grantedCount', { count: 2 })).toBe(
      'You have granted 2 applications access to your account.'
    )
  })

  it('shows the key when a text is missing', () => {
    // @ts-expect-error a key that isn't there is a type error
    expect(i18n.t('notThere')).toBe('notThere')
  })

  it('follows the browser only to a language Precogly has', () => {
    vi.stubGlobal('navigator', { languages: ['de-DE', 'en-GB'] })
    expect(browserLanguage()).toBe('en')
    vi.stubGlobal('navigator', { languages: ['ja'] })
    expect(browserLanguage()).toBe('en')
  })
})
