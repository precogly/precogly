import i18n from '@/i18n'

/** The words for a domain, an assessment type or a level. A code from an opened file that
 *  Precogly doesn't know is made readable: "data-act-impact" reads "Data act impact". */
export function wordLabel(value: string): string {
  const key = value.replace(/-(\w)/g, (_match, letter: string) => letter.toUpperCase())
  if (i18n.exists(`risks:codes.${key}`)) return i18n.t(`risks:codes.${key}` as 'risks:codes.security')
  const words = value.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function changedCount(count: number): string {
  return i18n.t('risks:labels.risksChangedSince', { count })
}
