import fs from 'node:fs'
import path from 'node:path'
import { expect, request, test as setup, type Page } from '@playwright/test'

import { ACCOUNTS, ADMIN_NAME, API_URL, apiAs, itemNamed, listAll, PASSWORD, SIGNED_IN_STORAGE_STATE, tokensFor } from './helpers'
import { fillSharedOrganization } from './shared-organization'

/**
 * The start of a new installation, as the first people live it: the first
 * screen, the first product, and a colleague who joins with a link. The other
 * signed-in specs then share this organization.
 *
 * It needs an empty installation. On one that these specs set up earlier, only
 * the sign-in is done again.
 */

async function isEmpty(): Promise<boolean> {
  const api = await request.newContext({ baseURL: API_URL })
  const { isOpen } = await (await api.get('/api/setup/')).json()
  await api.dispose()
  return isOpen
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

setup('a new installation, up to a colleague who signs in', async ({ page, browser }) => {
  setup.setTimeout(120_000)
  setup.skip(!(await isEmpty()), 'This installation is set up already.')

  await setup.step('every address shows the first screen', async () => {
    await page.goto('/settings/people')
    await expect(page.getByText('Welcome to Precogly')).toBeVisible()
    await page.getByLabel('Your email').fill(ACCOUNTS.admin)
    await page.getByLabel('Your name').fill(ADMIN_NAME)
    await page.getByLabel('Password').fill('password')
    await page.getByLabel('Organization name').fill('Example Company')
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByRole('alert')).toContainText('too common')
    await page.getByLabel('Password').fill(PASSWORD)
    await page.getByRole('button', { name: 'Create' }).click()
    await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible()
  })

  await setup.step('the setup guide is ticked by hand, hidden and brought back', async () => {
    const step = page.getByRole('checkbox', { name: 'Set up email' })
    await step.click()
    await expect(page.getByText('1 of 11 done')).toBeVisible()
    await step.click()
    await expect(page.getByText('0 of 11 done')).toBeVisible()
    await page.getByRole('button', { name: 'Hide' }).click()
    await expect(page.getByText('0 of 11 done')).toBeHidden()
    await page.getByRole('button', { name: ACCOUNTS.admin }).click()
    await page.getByRole('menuitem', { name: 'Setup guide' }).click()
    await expect(page.getByText('0 of 11 done')).toBeVisible()
  })

  await setup.step('add the first product', async () => {
    await page.getByRole('link', { name: 'Open: Define your portfolio types' }).click()
    await expect(page.getByRole('button', { name: 'Add item' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Define your types' }).click()
    const types = page.getByRole('dialog', { name: 'Portfolio types' })
    await expect(types.getByLabel('Type 1', { exact: true })).toHaveValue('Product line')
    await types.getByRole('button', { name: 'Save' }).click()
    await expect(types).toBeHidden()
    await page.getByRole('button', { name: 'Add item' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add portfolio item' })
    await dialog.getByLabel('Name').fill('Online services')
    await choose(page, 'Type', 'Product')
    await dialog.getByRole('button', { name: 'Add item' }).click()
    await expect(dialog).toBeHidden()
    await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  })

  await setup.step('name the OU types in our own words', async () => {
    await page.goto('/settings/org-units')
    await page.getByRole('button', { name: 'Define your types' }).click()
    const types = page.getByRole('dialog', { name: 'OU types' })
    await types.getByLabel('Type 1', { exact: true }).fill('Division')
    await types.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Types in order: Division · Team')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add OU' })).toBeVisible()
  })

  await setup.step('invite a colleague, who joins from another browser', async () => {
    await page.goto('/settings/people')
    await page.getByRole('button', { name: 'Add member' }).click()
    await page.getByRole('dialog').getByLabel('Email').fill(ACCOUNTS.grc)
    await choose(page, 'Preset', 'GRC')
    await page.getByRole('dialog').getByRole('button', { name: 'Add member' }).click()
    const link = await page.getByLabel('Invitation link').inputValue()

    const theirs = await (await browser.newContext()).newPage()
    await theirs.goto(link)
    await theirs.getByRole('link', { name: 'Create account' }).click()
    await theirs.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await theirs.getByLabel('Confirm Password').fill(PASSWORD)
    await theirs.getByRole('button', { name: 'Create account' }).click()
    await expect(theirs.getByRole('link', { name: 'Online services' })).toBeVisible()

    // The link again, somewhere they are not signed in.
    const later = await (await browser.newContext()).newPage()
    await later.goto(link)
    await expect(later.getByText('already used this invitation')).toBeVisible()
    await later.getByRole('link', { name: 'Sign in' }).click()
    await later.getByLabel('Email').fill(ACCOUNTS.grc)
    await later.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await later.getByRole('button', { name: 'Sign in' }).click()
    await expect(later.getByRole('link', { name: 'Online services' })).toBeVisible()
    await theirs.context().close()
    await later.context().close()
  })
})

setup('the organization the other specs share', async ({ baseURL }) => {
  setup.setTimeout(180_000)
  const api = await apiAs('admin')
  const models = await listAll<{ id: number }>(api, '/api/threat-models/')
  if (models.length === 0) await fillSharedOrganization(api)
  await itemNamed(api, 'Web app')
  await api.dispose()

  const { access, refresh } = await tokensFor('admin')
  fs.mkdirSync(path.dirname(SIGNED_IN_STORAGE_STATE), { recursive: true })
  const localStorage = [
    { name: 'precogly_access_token', value: access },
    { name: 'precogly_refresh_token', value: refresh },
  ]
  fs.writeFileSync(
    SIGNED_IN_STORAGE_STATE,
    JSON.stringify({ cookies: [], origins: [{ origin: baseURL, localStorage }] }, null, 2),
  )
})
