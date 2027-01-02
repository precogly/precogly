import i18n from '@/i18n'
import { ApiError } from './api'

function textIn(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textIn)
  if (value && typeof value === 'object') return Object.values(value).flatMap(textIn)
  return []
}

/** The server's own words for a refused request, or a plain fallback. */
export function errorMessage(error: unknown, fallback = i18n.t('common:errorMessage.somethingWentWrongTryAgain')): string {
  if (!(error instanceof ApiError)) return fallback
  if (error.status === 0) return i18n.t('common:errorMessage.couldNotReachTheServerTry')
  if (error.status >= 500) return fallback
  // A string body is an HTML or plain-text page, not a message for people.
  if (typeof error.data === 'string') return fallback
  return textIn(error.data).join(' ') || fallback
}
