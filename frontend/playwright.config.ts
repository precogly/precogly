import path from 'node:path'
import { defineConfig } from '@playwright/test'

// Written by e2e/start.setup.ts; carries the Admin's JWT pair.
const SIGNED_IN_STORAGE_STATE = path.join(process.cwd(), 'e2e', '.auth', 'signed-in.json')

export default defineConfig({
  testDir: './src',
  testMatch: '**/__tests__/e2e/**/*.spec.ts',
  timeout: 30_000,
  // One at a time: the specs share one organization, and some change its settings.
  workers: 1,
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    headless: true,
    screenshot: 'only-on-failure',
  },
  projects: [
    // Guest editor specs, which don't sign in.
    {
      name: 'chromium',
      // Until there is an organization, every address shows the first screen.
      dependencies: ['start'],
      use: { browserName: 'chromium' },
      testIgnore: '**/*.signed-in.spec.ts',
    },
    // The first screen up to a colleague who signs in, on an empty installation.
    {
      name: 'start',
      use: { browserName: 'chromium' },
      testDir: './e2e',
      testMatch: 'start.setup.ts',
    },
    // Specs that drive the signed-in app, in the organization `start` made.
    {
      name: 'signed-in',
      dependencies: ['start'],
      use: { browserName: 'chromium', storageState: SIGNED_IN_STORAGE_STATE },
      testMatch: '**/__tests__/e2e/**/*.signed-in.spec.ts',
    },
  ],
})
