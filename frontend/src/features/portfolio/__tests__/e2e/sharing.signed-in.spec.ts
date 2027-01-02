import { expect, test } from '@playwright/test'

import { apiAs, createSystem, listAll, ok, pageAs, uniqueName } from '../../../../../e2e/helpers'

/** Sharing one item, and what an OU admin may do. On systems of the spec's own. */

type Membership = { id: number; person: { email: string }; orgUnitName: string }

test('an item is shared by email, and its guest sees nothing else', async ({ page, browser }) => {
  const api = await apiAs('admin')
  const system = await createSystem(api)
  await api.dispose()
  const email = `guest-${Date.now()}@partner.test`

  await page.goto(`/portfolio/${system.id}`)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `Share "${system.name}"` })
  await dialog.getByLabel('Add a person or an OU').fill(email)
  await dialog.getByRole('combobox', { name: 'Preset' }).click()
  await page.getByRole('option', { name: 'Auditor' }).click()
  await dialog.getByRole('button', { name: 'Share', exact: true }).click()
  const link = await dialog.getByLabel('Invitation link').inputValue()

  // Without this, a new context starts signed in as the Admin.
  const signedOut = { storageState: { cookies: [], origins: [] } }
  const guest = await (await browser.newContext(signedOut)).newPage()
  await guest.goto(link)
  await expect(guest.getByText(system.name)).toBeVisible()
  await guest.getByRole('link', { name: 'Create account' }).click()
  await guest.getByLabel('Password', { exact: true }).fill('correct-horse-battery')
  await guest.getByLabel('Confirm Password').fill('correct-horse-battery')
  await guest.getByRole('button', { name: 'Create account' }).click()
  await expect(guest.getByRole('heading', { name: system.name })).toBeVisible()
  await expect(guest.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0)
  await guest.goto('/')
  await expect(guest.getByText('1 item', { exact: true })).toBeVisible()

  await page.goto('/settings/org-unit-access')
  await page.getByRole('button', { name: `Remove ${email} from ${system.name}` }).click()
  await expect(page.getByText(`Removed ${email}`)).toBeVisible()
  await guest.reload()
  await expect(guest.getByText(/Nobody has added you/)).toBeVisible()
  await guest.context().close()
})

test('an OU admin manages their own team, up to their own levels', async ({ browser }) => {
  const api = await apiAs('admin')
  const memberships = await listAll<Membership>(api, '/api/memberships/')
  const analysts = memberships.find((row) => row.orgUnitName === 'Web team')!
  const url = `/api/memberships/${analysts.id}/`
  await ok(await api.patch(url, { data: { isOrgUnitAdmin: true } }))

  try {
    const analyst = await pageAs(browser, 'analyst')
    await analyst.goto('/settings/people')
    await analyst.getByRole('button', { name: 'Add member' }).click()
    const dialog = analyst.getByRole('dialog', { name: 'Add member' })
    await dialog.getByRole('combobox', { name: 'Threat Models' }).click()
    await expect(analyst.getByRole('option')).toHaveText(['Invisible', 'Read', 'Write'])
    await analyst.keyboard.press('Escape')
    const email = `${uniqueName('new').replace(' ', '-')}@example.com`
    await dialog.getByLabel('Email').fill(email)
    await dialog.getByRole('button', { name: 'Add member' }).click()
    await analyst.getByRole('button', { name: 'Done' }).click()

    const row = analyst.getByRole('row').filter({ hasText: email })
    await expect(row).toContainText('Web team')
    await row.getByRole('button', { name: 'Cancel' }).click()
    await analyst.getByRole('button', { name: 'Cancel invitation' }).click()
    await expect(row).toHaveCount(0)
    await expect(analyst.getByRole('link', { name: 'OU tree' })).toHaveCount(0)
    await analyst.context().close()
  } finally {
    await ok(await api.patch(url, { data: { isOrgUnitAdmin: false } }))
    await api.dispose()
  }
})

test('with Risk Assessments off, no screen offers a level for it', async ({ page }) => {
  const api = await apiAs('admin')
  const system = await createSystem(api)
  const [organization] = await listAll<{ id: number }>(api, '/api/organizations/')
  const turn = async (riskAssessmentsEnabled: boolean) =>
    ok(
      await api.patch(`/api/organizations/${organization.id}/`, {
        data: { riskAssessmentsEnabled },
      }),
    )
  await turn(false)
  try {
    await page.goto(`/portfolio/${system.id}`)
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByRole('dialog').getByLabel('Threat Models')).toBeVisible()
    await expect(page.getByText('Risk Assessments')).toHaveCount(0)
    await page.goto('/settings/people')
    await page.getByRole('button', { name: 'Add member' }).click()
    await expect(page.getByRole('dialog').getByLabel('Threat Models')).toBeVisible()
    await expect(page.getByText('Risk Assessments')).toHaveCount(0)
  } finally {
    await turn(true)
    await api.dispose()
  }
})
