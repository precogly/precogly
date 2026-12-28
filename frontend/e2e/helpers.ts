import path from 'node:path'
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test'

/**
 * For the signed-in specs: the accounts of e2e/start.setup.ts, and the API calls that set up
 * rows of a spec's own, so no spec depends on what another left behind.
 */

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8000'
export const PASSWORD = 'correct-horse-battery'
export const SIGNED_IN_STORAGE_STATE = path.join(process.cwd(), 'e2e', '.auth', 'signed-in.json')
export const ADMIN_NAME = 'Ada Admin'

export const ACCOUNTS = {
  admin: 'admin@precogly.dev',
  analyst: 'analyst@precogly.dev',
  grc: 'grc@precogly.dev',
} as const

export type Account = keyof typeof ACCOUNTS

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
}

export async function tokensFor(account: Account): Promise<{ access: string; refresh: string }> {
  const api = await request.newContext({ baseURL: API_URL })
  const response = await api.post('/api/auth/login/', {
    data: { email: ACCOUNTS[account], password: PASSWORD },
  })
  expect(
    response.ok(),
    'These specs need an empty installation, or one they set up themselves: ' +
      (await response.text()),
  ).toBe(true)
  const tokens = await response.json()
  await api.dispose()
  return tokens
}

export async function apiAs(account: Account): Promise<APIRequestContext> {
  const { access } = await tokensFor(account)
  return request.newContext({
    baseURL: API_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${access}` },
  })
}

/** A page of its own, signed in as one of the accounts. */
export async function pageAs(browser: Browser, account: Account): Promise<Page> {
  const { access, refresh } = await tokensFor(account)
  const context = await browser.newContext()
  await context.addInitScript(
    ([accessToken, refreshToken]) => {
      localStorage.setItem('precogly_access_token', accessToken)
      localStorage.setItem('precogly_refresh_token', refreshToken)
    },
    [access, refresh],
  )
  return context.newPage()
}

export async function ok<T>(response: Awaited<ReturnType<APIRequestContext['get']>>): Promise<T> {
  expect(response.ok(), `${response.url()} ${await response.text()}`).toBe(true)
  return (await response.json()) as T
}

type Named = { id: number; name: string }

export async function listAll<T>(api: APIRequestContext, path: string): Promise<T[]> {
  const body = await ok<T[] | { results: T[] }>(await api.get(path))
  return Array.isArray(body) ? body : body.results
}

export async function itemNamed(api: APIRequestContext, name: string): Promise<number> {
  const items = await listAll<Named>(api, '/api/portfolio-items/?page_size=1000')
  const item = items.find((row) => row.name === name)
  if (!item) throw new Error(`No portfolio item "${name}"`)
  return item.id
}

/**
 * A threat model of the spec's own on a shared item, with the demo pack's AWS
 * serverless diagram, so its components get library threats suggested.
 */
export async function createModelWithDiagram(
  api: APIRequestContext,
  itemName = 'Web app',
  name = uniqueName('E2E model'),
): Promise<{ modelId: number; diagramId: number; name: string; itemId: number }> {
  const itemId = await itemNamed(api, itemName)
  const model = await ok<Named>(
    await api.post('/api/threat-models/', { data: { name, portfolioItem: itemId } }),
  )
  const templates = await listAll<Named & { canvasData: unknown }>(api, '/api/dfd-templates/')
  const template = templates.find((row) => /serverless/i.test(row.name))
  if (!template) throw new Error('The demo pack has no serverless template')
  const { canvasData } = template
  const diagram = await ok<{ id: number }>(
    await api.post('/api/diagrams/create_for_threat_model/', {
      data: { threatModelId: model.id, name: 'Data flow', canvasData },
    }),
  )
  // Saving the canvas is what makes the components, flows and zones.
  await ok(await api.patch(`/api/diagrams/${diagram.id}/`, { data: { canvasData } }))
  return { modelId: model.id, diagramId: diagram.id, name, itemId }
}

/** A system of the spec's own under "Online services", which it inherits from. */
export async function createSystem(api: APIRequestContext, name = uniqueName('E2E system')) {
  const items = await listAll<{ id: number; name: string; type: number }>(
    api,
    '/api/portfolio-items/?page_size=1000',
  )
  const sibling = items.find((row) => row.name === 'Web app')
  const product = items.find((row) => row.name === 'Online services')
  if (!sibling || !product) throw new Error('The shared items are missing')
  const item = await ok<Named>(
    await api.post('/api/portfolio-items/', {
      data: { name, parent: product.id, type: sibling.type },
    }),
  )
  return { id: item.id, name }
}
