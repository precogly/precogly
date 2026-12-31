import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ACCESS_KEY = 'precogly_access_token'
const REFRESH_KEY = 'precogly_refresh_token'

function jsonResponse(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function sentToken(fetchMock: ReturnType<typeof vi.fn>, callIndex: number): string | null {
  const init = fetchMock.mock.calls[callIndex][1] as RequestInit
  return new Headers(init.headers).get('Authorization')
}

describe('apiFetch session handling', () => {
  let storage: Map<string, string>
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.resetModules()
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })
    vi.stubGlobal('document', { cookie: '' })
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    storage.set(ACCESS_KEY, 'old-access')
    storage.set(REFRESH_KEY, 'old-refresh')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('stores the rotated refresh token from a refresh', async () => {
    const { apiFetch } = await import('../api')
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(200, { access: 'new-access', refresh: 'new-refresh' }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))

    await expect(apiFetch('/threat-models/')).resolves.toEqual({ ok: true })

    expect(storage.get(ACCESS_KEY)).toBe('new-access')
    expect(storage.get(REFRESH_KEY)).toBe('new-refresh')
    expect(sentToken(fetchMock, 2)).toBe('Bearer new-access')
  })

  it('refreshes once when several requests get 401 together', async () => {
    const { apiFetch } = await import('../api')
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/token/refresh/')) {
        return jsonResponse(200, { access: 'new-access', refresh: 'new-refresh' })
      }
      const authorization = new Headers(init.headers).get('Authorization')
      return authorization === 'Bearer new-access' ? jsonResponse(200, {}) : jsonResponse(401)
    })

    await Promise.all([apiFetch('/a/'), apiFetch('/b/'), apiFetch('/c/')])

    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/token/refresh/'),
    )
    expect(refreshCalls).toHaveLength(1)
  })

  it('announces session expiry and clears tokens when refresh fails', async () => {
    const { apiFetch, ApiError, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Token is blacklisted' }))

    await expect(apiFetch('/threat-models/x/')).rejects.toBeInstanceOf(ApiError)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(storage.has(ACCESS_KEY)).toBe(false)
    expect(storage.has(REFRESH_KEY)).toBe(false)
  })

  it('retries with a token another request already refreshed, without refreshing again', async () => {
    const { apiFetch } = await import('../api')
    fetchMock.mockImplementationOnce(async () => {
      // While this request was in flight, another one refreshed and stored new tokens.
      storage.set(ACCESS_KEY, 'new-access')
      storage.set(REFRESH_KEY, 'new-refresh')
      return jsonResponse(401)
    })
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }))

    await expect(apiFetch('/threat-models/')).resolves.toEqual({ ok: true })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentToken(fetchMock, 1)).toBe('Bearer new-access')
  })

  it('announces expiry on a 401 sent without a token, as after another tab cleared them', async () => {
    const { apiFetch, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    storage.clear()
    fetchMock.mockResolvedValueOnce(jsonResponse(401))

    await expect(apiFetch('/threat-models/')).rejects.toMatchObject({ status: 401 })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps the tokens another tab stored when this tab loses the refresh race', async () => {
    const { apiFetch, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockImplementationOnce(async () => {
        // The other tab refreshed first, so this tab's refresh token is blacklisted.
        storage.set(ACCESS_KEY, 'other-tab-access')
        storage.set(REFRESH_KEY, 'other-tab-refresh')
        return jsonResponse(401, { detail: 'Token is blacklisted' })
      })
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))

    await expect(apiFetch('/threat-models/')).resolves.toEqual({ ok: true })

    expect(sentToken(fetchMock, 2)).toBe('Bearer other-tab-access')
    expect(storage.get(REFRESH_KEY)).toBe('other-tab-refresh')
    expect(listener).not.toHaveBeenCalled()
  })

  it.each([
    ['a server error', () => jsonResponse(503)],
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('keeps the session when refresh fails with %s', async (_description, refreshResult) => {
    const { apiFetch, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock.mockResolvedValueOnce(jsonResponse(401)).mockImplementationOnce(refreshResult)

    await expect(apiFetch('/threat-models/')).rejects.toMatchObject({ name: 'ApiError' })

    expect(listener).not.toHaveBeenCalled()
    expect(storage.get(ACCESS_KEY)).toBe('old-access')
    expect(storage.get(REFRESH_KEY)).toBe('old-refresh')
  })

  it('refreshes for a file upload and announces expiry when that fails', async () => {
    const { api, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(200, { access: 'new-access', refresh: 'new-refresh' }))
      .mockResolvedValueOnce(jsonResponse(201, { id: 1 }))
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Token is blacklisted' }))

    const file = new File(['diagram'], 'diagram.png', { type: 'image/png' })
    await expect(api.uploadFile('/reference-images/', file)).resolves.toEqual({ id: 1 })
    expect(sentToken(fetchMock, 2)).toBe('Bearer new-access')
    expect(storage.get(REFRESH_KEY)).toBe('new-refresh')
    expect(listener).not.toHaveBeenCalled()

    await expect(api.uploadFile('/reference-images/', file)).rejects.toMatchObject({ status: 401 })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(storage.has(ACCESS_KEY)).toBe(false)
  })

  it('does not announce expiry when logging out with an expired session', async () => {
    const { logout, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(401, { detail: 'Token is blacklisted' }))

    await logout()

    expect(listener).not.toHaveBeenCalled()
    expect(storage.has(ACCESS_KEY)).toBe(false)
  })

  it('does not announce expiry for other errors', async () => {
    const { apiFetch, onSessionExpired } = await import('../api')
    const listener = vi.fn()
    onSessionExpired(listener)
    fetchMock.mockResolvedValueOnce(jsonResponse(404))

    await expect(apiFetch('/threat-models/missing/')).rejects.toMatchObject({ status: 404 })

    expect(listener).not.toHaveBeenCalled()
    expect(storage.get(ACCESS_KEY)).toBe('old-access')
  })
})

describe('getPage', () => {
  let storage: Map<string, string>
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.resetModules()
    storage = new Map()

    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    })

    vi.stubGlobal('document', { cookie: '' })

    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    storage.set(ACCESS_KEY, 'old-access')
    storage.set(REFRESH_KEY, 'old-refresh')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns a paginated response unchanged', async () => {
    const { getPage } = await import('../api')

    const page = {
      count: 2,
      next: null,
      previous: null,
      results: [{ id: 1 }, { id: 2 }],
    }

    fetchMock.mockResolvedValueOnce(jsonResponse(200, page))

    await expect(getPage('/items/')).resolves.toEqual(page)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/items/')
  })

  it('converts a plain array into a paginated response', async () => {
    const { getPage } = await import('../api')

    const items = [{ id: 1 }, { id: 2 }]

    fetchMock.mockResolvedValueOnce(jsonResponse(200, items))

    await expect(getPage('/items/')).resolves.toEqual({
      count: 2,
      next: null,
      previous: null,
      results: items,
    })
  })

  it('preserves existing query parameters when adding pagination', async () => {
    const { getPage } = await import('../api')

    fetchMock.mockResolvedValueOnce(jsonResponse(200, []))

    await getPage('/items/?status=active', {
      page: 2,
      pageSize: 25,
    })

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/items/?status=active&page=2&page_size=25',
    )
  })

  it('does not add pagination parameters when they are omitted', async () => {
    const { getPage } = await import('../api')

    fetchMock.mockResolvedValueOnce(jsonResponse(200, []))

    await getPage('/items/')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/items/')
  })

  it('adds page_size when only pageSize is provided', async () => {
    const { getPage } = await import('../api')

    fetchMock.mockResolvedValueOnce(jsonResponse(200, []))

    await getPage('/items/', { pageSize: 50 })

    expect(fetchMock.mock.calls[0][0]).toBe('/api/items/?page_size=50')
  })
})
