import { ApiError } from './api'

function textIn(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textIn)
  if (value && typeof value === 'object') return Object.values(value).flatMap(textIn)
  return []
}

/** The server's own words for a refused request, or a plain fallback. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!(error instanceof ApiError)) return fallback
  if (error.status === 0) return 'Could not reach the server. Try again.'
  if (error.status >= 500) return fallback
  // A string body is an HTML or plain-text page, not a message for people.
  if (typeof error.data === 'string') return fallback
  return textIn(error.data).join(' ') || fallback
}
