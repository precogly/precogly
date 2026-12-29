/**
 * The words on screen. English is the only language so far.
 *
 * A feature keeps its own in `src/features/<feature>/locales/en.json`, as a namespace
 * named after it. To add one, import the file here and list it under `en`.
 */
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import oauth from '@/features/oauth/locales/en.json'
import common from './locales/en/common.json'

export const defaultNS = 'common'

export const resources = {
  en: { common, oauth },
}

export const LANGUAGES = Object.keys(resources)

/** For someone who isn't signed in, as in the guest editor: the browser's language
 *  when Precogly has it, otherwise English. */
export function browserLanguage(): string {
  const wanted = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])
  return (
    wanted.map((tag) => tag.split('-')[0]).find((language) => LANGUAGES.includes(language)) ?? 'en'
  )
}

/** The language on screen, as a code: 'en'. */
export function currentLanguage(): string {
  return i18n.resolvedLanguage ?? 'en'
}

void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  lng: browserLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGUAGES,
  // The words are bundled, so they are there on the first render.
  initAsync: false,
  // React already escapes what it renders.
  interpolation: { escapeValue: false },
})

export default i18n
