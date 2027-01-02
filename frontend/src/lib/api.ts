/**
 * API client with authentication support.
 *
 * Handles JWT token management and provides typed fetch wrapper.
 */

import i18n from '@/i18n'
import { currentLanguage } from '@/i18n'

export const API_BASE = '/api'

// Token storage keys
const TOKEN_KEY = 'precogly_access_token'
const REFRESH_TOKEN_KEY = 'precogly_refresh_token'

// Token management
export function getAccessToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setTokens(access: string, refresh: string): void {
  localStorage.setItem(TOKEN_KEY, access)
  localStorage.setItem(REFRESH_TOKEN_KEY, refresh)
}

export function clearTokens(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  // Clear Django session cookies that may have been set
  document.cookie = 'sessionid=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;'
  document.cookie = 'csrftoken=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT;'
}

export function isAuthenticated(): boolean {
  return !!getAccessToken()
}

// API Error class
export class ApiError extends Error {
  status: number
  data?: unknown

  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

// Session expiry. fetchWithAuth announces it when a request still gets 401 after
// trying to refresh, so the React auth state can sign the user out of the UI. An
// EventTarget rather than `window`, so the API layer also runs under node in tests.
const sessionEvents = new EventTarget()
const SESSION_EXPIRED_EVENT = 'session-expired'

export function onSessionExpired(listener: () => void): () => void {
  sessionEvents.addEventListener(SESSION_EXPIRED_EVENT, listener)
  return () => sessionEvents.removeEventListener(SESSION_EXPIRED_EVENT, listener)
}

/**
 * Returns a new access token, or null when the session is over. Throws an ApiError
 * when the refresh could not be tried (network error, server error), so a brief
 * outage fails the request instead of signing the user out.
 */
async function requestNewAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) return null

  let response: Response
  try {
    response = await fetch(`${API_BASE}/auth/token/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': currentLanguage() },
      body: JSON.stringify({ refresh: refreshToken }),
    })
  } catch {
    throw new ApiError(i18n.t('common:api.couldNotRefreshTheSession'), 0)
  }

  if (response.ok) {
    // SIMPLE_JWT rotates refresh tokens and blacklists the one just used, so the
    // response's refresh token must replace it or the next refresh fails.
    const data = await response.json()
    setTokens(data.access, data.refresh ?? refreshToken)
    return data.access
  }

  if (response.status !== 400 && response.status !== 401) {
    throw new ApiError(i18n.t('common:api.couldNotRefreshTheSession'), response.status)
  }

  // Rejected. If another tab refreshed meanwhile, this tab sent the refresh token
  // that tab just blacklisted: use the tokens it stored rather than clearing them.
  if (getRefreshToken() !== refreshToken) {
    return getAccessToken()
  }
  clearTokens()
  return null
}

// One refresh at a time. Requests that get 401 together share it: a second refresh
// would send the refresh token the first one just blacklisted.
let refreshInFlight: Promise<string | null> | null = null

function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestNewAccessToken().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

function apiUrl(endpoint: string): string {
  return endpoint.startsWith('/') ? `${API_BASE}${endpoint}` : `${API_BASE}/${endpoint}`
}

/**
 * fetch with the access token. On 401 it refreshes once and retries. A 401 that
 * survives that means the session is over: the tokens are cleared and, unless
 * `announceExpiry` is false, the expiry event fires.
 *
 * The event fires whether or not this request sent a token. Another tab may have
 * cleared the shared localStorage, and this tab's React state must still find out.
 */
async function fetchWithAuth(
  url: string,
  init: RequestInit,
  { announceExpiry = true }: { announceExpiry?: boolean } = {}
): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Accept-Language', currentLanguage())
  const token = getAccessToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  let response = await fetch(url, { ...init, headers })
  if (response.status !== 401) {
    return response
  }

  if (token) {
    // Another request, or another tab, may have refreshed while this one was in flight.
    const storedToken = getAccessToken()
    const newToken = storedToken && storedToken !== token ? storedToken : await refreshAccessToken()
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`)
      response = await fetch(url, { ...init, headers })
    }
  }

  if (response.status === 401) {
    clearTokens()
    if (announceExpiry) {
      sessionEvents.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    }
  }
  return response
}

/** Throws an ApiError for a failed response, otherwise returns its JSON body. */
async function readJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorData: unknown
    try {
      errorData = await response.json()
    } catch {
      errorData = await response.text()
    }
    throw new ApiError(
      i18n.t('common:api.apiError', { status: response.status, statusText: response.statusText }),
      response.status,
      errorData
    )
  }

  // Return JSON or empty object for 204
  if (response.status === 204) {
    return {} as T
  }

  // "Nothing set" comes back as an empty body.
  const body = await response.text()
  return (body ? JSON.parse(body) : null) as T
}

// Main fetch wrapper with auth
export async function apiFetch<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers)
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetchWithAuth(apiUrl(endpoint), { ...options, headers })
  return readJsonResponse<T>(response)
}

// Convenience methods
export const api = {
  get: <T>(endpoint: string) => apiFetch<T>(endpoint),

  post: <T>(endpoint: string, data?: unknown) =>
    apiFetch<T>(endpoint, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    }),

  patch: <T>(endpoint: string, data: unknown) =>
    apiFetch<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  put: <T>(endpoint: string, data: unknown) =>
    apiFetch<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: <T>(endpoint: string) =>
    apiFetch<T>(endpoint, { method: 'DELETE' }),

  uploadFile: async <T>(
    endpoint: string,
    file: File,
    additionalData?: Record<string, string | string[]>,
    fieldName: string = 'image'
  ): Promise<T> => {
    const formData = new FormData()
    formData.append(fieldName, file)
    formData.append('filename', file.name)

    if (additionalData) {
      Object.entries(additionalData).forEach(([key, value]) => {
        // A list is sent as the same field several times.
        for (const single of [value].flat()) formData.append(key, single)
      })
    }

    // No Content-Type: the browser sets it, with the boundary, for FormData.
    const response = await fetchWithAuth(apiUrl(endpoint), { method: 'POST', body: formData })
    return readJsonResponse<T>(response)
  },
}

// Paginated list endpoints

/** One page of a DRF `PageNumberPagination` response. */
export interface Page<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

/**
 * Fetch one page of a list endpoint.
 *
 * List endpoints are paginated by default, but a viewset may set
 * `pagination_class = None` and return a bare array — many do. Both shapes come
 * back as a `Page` so callers never branch: a bare array is reported as a single
 * page holding everything.
 *
 * `pageSize` is capped server-side by `ClientSizedPagination.max_page_size`;
 * asking for more silently yields the cap rather than erroring.
 */
export async function getPage<T>(
  endpoint: string,
  params: { page?: number; pageSize?: number } = {}
): Promise<Page<T>> {
  const query = new URLSearchParams()
  if (params.page !== undefined) query.set('page', String(params.page))
  // Snake case deliberately. The camelCase parser rewrites request bodies and
  // leaves query strings alone, so DRF reads this key verbatim as `page_size`.
  if (params.pageSize !== undefined) query.set('page_size', String(params.pageSize))

  const separator = endpoint.includes('?') ? '&' : '?'
  const url = query.size > 0 ? `${endpoint}${separator}${query}` : endpoint

  const response = await apiFetch<Page<T> | T[]>(url)
  if (Array.isArray(response)) {
    return { count: response.length, next: null, previous: null, results: response }
  }
  return response
}

/** Every row of a list, for screens that need them all, such as a diagram. */
export async function fetchAllPages<Row>(endpoint: string): Promise<Row[]> {
  const rows: Row[] = []
  for (let page = 1; ; page += 1) {
    const response = await getPage<Row>(endpoint, { page, pageSize: 200 })
    rows.push(...response.results)
    if (!response.next) return rows
  }
}

// Auth API
export interface LoginCredentials {
  email: string
  password: string
}

export interface CurrentUser {
  pk: number
  email: string
  /** A code of `LANGUAGES`: 'en'. */
  language: string
}

export interface LoginResponse {
  access: string
  refresh: string
  user: CurrentUser
}

export interface RegisterInput {
  email: string
  password1: string
  password2: string
  name?: string
  /** The token of the invitation link. */
  invitation: string
}

export async function login(credentials: LoginCredentials): Promise<LoginResponse> {
  // Clear any stale session/CSRF cookies before login to prevent CSRF validation
  // errors when Django's SessionAuthentication sees an expired sessionid cookie
  clearTokens()

  const response = await fetch(`${API_BASE}/auth/login/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept-Language': currentLanguage() },
    body: JSON.stringify(credentials),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new ApiError(i18n.t('common:api.loginFailed'), response.status, error)
  }

  const data = await response.json()
  setTokens(data.access, data.refresh)
  return data
}

export async function register(input: RegisterInput): Promise<LoginResponse> {
  // Clear any stale session/CSRF cookies before registration
  clearTokens()

  const payload = {
    email: input.email,
    password1: input.password1,
    password2: input.password2,
    name: input.name,
    invitation: input.invitation,
  }

  const response = await fetch(`${API_BASE}/auth/registration/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept-Language': currentLanguage() },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    const error = await response.json()
    throw new ApiError(i18n.t('common:api.registrationFailed'), response.status, error)
  }

  const data = await response.json()
  setTokens(data.access, data.refresh)
  return data
}

export async function logout(): Promise<void> {
  try {
    // A 401 here is not news: the user is signing out anyway, and announcing expiry
    // would send them to /login?redirect=<this page>, which the next person to sign
    // in on this browser would then land on.
    await fetchWithAuth(apiUrl('/auth/logout/'), { method: 'POST' }, { announceExpiry: false })
  } finally {
    clearTokens()
  }
}

export async function getCurrentUser() {
  return apiFetch<CurrentUser>('/auth/user/')
}
