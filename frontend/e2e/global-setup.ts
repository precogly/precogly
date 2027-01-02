/**
 * Waits for the stack to answer. `docker compose -f docker-compose.dev.yml up`
 * starts one. The organization the signed-in specs share is made afterwards, by
 * e2e/start.setup.ts.
 */
import type { FullConfig } from '@playwright/test'
import { API_URL } from './helpers'

const READY_TIMEOUT_MS = 180_000

async function waitUntilReady(url: string, label: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
      lastError = `${response.status} ${response.statusText}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000))
  }
  throw new Error(`${label} at ${url} did not become ready: ${lastError}`)
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  await waitUntilReady(`${API_URL}/api/health/`, 'backend')
  await waitUntilReady(config.projects[0]?.use?.baseURL ?? 'http://localhost:5173', 'frontend')
}
