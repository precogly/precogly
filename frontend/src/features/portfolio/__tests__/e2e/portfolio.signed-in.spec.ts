import { expect, test, type Page } from '@playwright/test'

import { apiAs, itemNamed, createSystem, listAll, uniqueName } from '../../../../../e2e/helpers'

/**
 * The Portfolio and one item's page. Items the spec changes are its own, under
 * "Online services", so it can run again on the same database.
 */

function modelRow(page: Page, modelName: string) {
  return page.getByRole('row').filter({ hasText: modelName })
}

async function addControl(systemId: number, name: string) {
  const api = await apiAs('admin')
  const response = await api.post('/api/controls/', {
    data: { portfolioItem: systemId, name, status: 'implemented' },
  })
  expect(response.ok(), await response.text()).toBe(true)
  await api.dispose()
}

test('the figures follow the scope in the address and lead to the item', async ({ page }) => {
  const api = await apiAs('admin')
  const system = await createSystem(api)
  const orgUnits = await listAll<{ id: number; name: string }>(api, '/api/org-units/')
  await api.dispose()
  await addControl(system.id, uniqueName('Backups'))
  const webTeam = orgUnits.find((unit) => unit.name === 'Web team')!

  await page.goto(`/?scope=${webTeam.id}`)
  await expect(page.getByRole('combobox', { name: 'Scope' })).toHaveText('Web team')
  const table = page.getByRole('table')
  await expect(table.getByRole('link', { name: 'Web app', exact: true })).toBeVisible()
  await expect(table.getByRole('link', { name: 'Tenant platform', exact: true })).toHaveCount(0)
  await expect(page.getByText('1 item', { exact: true })).toBeVisible()
  for (const figure of ['Threats mitigated', 'Controls verified', 'Requirements met', 'Waiting for my review']) {
    await expect(page.getByText(figure, { exact: true }).first()).toBeVisible()
  }

  // The address alone decides what is shown; without it everything is back.
  await page.goto('/')
  await expect(table.getByRole('link', { name: 'Tenant platform', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Find an item' }).fill(system.name)
  await expect(page).toHaveURL(/[?&]q=E2E/)
  await expect(table.getByRole('link', { name: 'Tenant platform', exact: true })).toHaveCount(0)
  await expect(modelRow(page, system.name)).toContainText('0 / 1')

  await table.getByRole('link', { name: system.name, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/portfolio/${system.id}/overview$`))
  await expect(page.getByRole('link', { name: /^Controls verified 0% 0 \/ 1/ })).toBeVisible()
})

test("an item's details are edited in Settings and shown on its page", async ({ page }) => {
  const api = await apiAs('admin')
  const system = await createSystem(api)
  await api.dispose()
  const description = uniqueName('Takes card payments for')
  const externalId = uniqueName('APP').replaceAll(' ', '-')

  await page.goto(`/portfolio/${system.id}`)
  await page.getByRole('button', { name: 'Details' }).click()
  const details = page.getByRole('dialog', { name: system.name })
  await expect(details).not.toContainText(description)
  await details.getByRole('link', { name: 'Edit in Settings' }).click()

  await page.getByRole('button', { name: `Edit ${system.name}`, exact: true }).click()
  const form = page.getByRole('dialog', { name: `Edit ${system.name}` })
  const references = form.getByRole('region', { name: 'External references' })
  await references.getByRole('button', { name: 'Reference' }).click()
  const newReference = page.getByRole('dialog', { name: 'Add external reference' })
  await newReference.getByRole('textbox', { name: 'Source' }).fill('cmdb')
  await newReference.getByRole('textbox', { name: 'ID' }).fill(externalId)
  await newReference.getByRole('button', { name: 'Add' }).click()
  await expect(references).toContainText(`cmdb ${externalId}`)

  await form.getByRole('button', { name: 'Name and details' }).click()
  await form.getByRole('textbox', { name: 'Description' }).fill(description)
  await form.getByRole('combobox', { name: 'Criticality' }).click()
  await page.getByRole('option', { name: 'Critical' }).click()
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toBeHidden()

  await page.goto(`/portfolio/${system.id}`)
  await expect(page.getByRole('definition').filter({ hasText: 'Critical' })).toBeVisible()
  await page.getByRole('button', { name: 'Details' }).click()
  await expect(details).toContainText(description)
  await expect(details).toContainText(`cmdb ${externalId}`)
})

test('a threat model is created on an item, a second one made main, and deleted', async ({ page }) => {
  const api = await apiAs('admin')
  const system = await createSystem(api)
  await api.dispose()
  const [firstName, secondName] = [uniqueName('Checkout'), uniqueName('Refunds')]

  const tabPath = `/portfolio/${system.id}/threat-models`
  for (const name of [firstName, secondName]) {
    await page.goto(tabPath)
    await page.getByRole('button', { name: 'New threat model' }).click()
    const dialog = page.getByRole('dialog', { name: 'New Threat Model' })
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(name)
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(page).toHaveURL(/\/threat-models\/\d+\/overview$/)
  }

  await page.goto(tabPath)
  await expect(modelRow(page, firstName)).toContainText('Main')
  await page.getByRole('button', { name: `Actions for ${secondName}` }).click()
  await page.getByRole('menuitem', { name: 'Make main' }).click()
  await expect(modelRow(page, secondName).getByText('Main', { exact: true })).toBeVisible()
  await expect(modelRow(page, firstName).getByText('Main', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: `Actions for ${firstName}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: /^Delete/ }).click()
  await expect(modelRow(page, firstName)).toHaveCount(0)
  await expect(modelRow(page, secondName)).toBeVisible()
})

test('every tab of an item can be left again, Verifications too', async ({ page }) => {
  const api = await apiAs('admin')
  const itemId = await itemNamed(api, 'Web app')
  await api.dispose()

  await page.goto(`/portfolio/${itemId}/overview`)
  for (const [name, address] of [
    ['Verifications', 'verifications/requirements'],
    ['Overview', 'overview'],
    ['Verifications', 'verifications/requirements'],
    ['Plans', 'verifications/plans'],
    ['Threat Models', 'threat-models'],
    ['Risk Assessments', 'risk-assessments'],
  ]) {
    const tab = page.getByRole('tab', { name, exact: true })
    await tab.click()
    await expect(page).toHaveURL(new RegExp(`/portfolio/${itemId}/${address}$`))
    await expect(tab).toHaveAttribute('aria-selected', 'true')
  }
  await page.goBack()
  await expect(page).toHaveURL(/\/threat-models$/)
})
