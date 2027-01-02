/**
 * Every date and number on screen is written here, in the language of the app and
 * never in the browser's, so two people looking at one record read the same thing.
 */
import { formatDistanceToNow, type Locale } from 'date-fns'
import { enUS } from 'date-fns/locale'
import { currentLanguage } from '@/i18n'

type DateValue = string | Date | null | undefined

const FORMAT_LOCALES: Record<string, string> = { en: 'en-US' }
const DATE_FNS_LOCALES: Record<string, Locale> = { en: enUS }

const formatLocale = () => FORMAT_LOCALES[currentLanguage()] ?? 'en-US'

function toDate(value: string | Date): Date {
  // A date without a time is that day here, not midnight in UTC.
  return new Date(typeof value === 'string' && value.length === 10 ? `${value}T00:00:00` : value)
}

function formatWith(value: DateValue, options: Intl.DateTimeFormatOptions): string {
  return value ? new Intl.DateTimeFormat(formatLocale(), options).format(toDate(value)) : ''
}

/** "Nov 15, 2026", or long: "November 15, 2026". Nothing for no date. */
export function formatDate(value: DateValue, style: 'short' | 'long' = 'short'): string {
  return formatWith(value, {
    year: 'numeric',
    month: style === 'long' ? 'long' : 'short',
    day: 'numeric',
  })
}

/** "Nov 15, 2026, 2:30 PM" */
export function formatDateTime(value: DateValue): string {
  return formatWith(value, { dateStyle: 'medium', timeStyle: 'short' })
}

/** "Nov" */
export function formatMonth(value: DateValue): string {
  return formatWith(value, { month: 'short' })
}

/** "3 days ago" */
export function formatRelative(value: DateValue): string {
  if (!value) return ''
  const locale = DATE_FNS_LOCALES[currentLanguage()] ?? enUS
  return formatDistanceToNow(toDate(value), { addSuffix: true, locale })
}

/** "1,234.5" */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(formatLocale(), options).format(value)
}

/** "$1,234.50" */
export function formatCurrency(
  value: number,
  currency: string,
  options?: Intl.NumberFormatOptions
): string {
  return formatNumber(value, { style: 'currency', currency, ...options })
}
