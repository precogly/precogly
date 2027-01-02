import { expect, test, type Page } from '@playwright/test'

import { ADMIN_NAME, apiAs, createModelWithDiagram, listAll, pageAs } from '../../../../../e2e/helpers'

/**
 * Versions of a threat model, on a model of the spec's own on "Web app": the
 * analyst attests it, or, with "Security approves", submits it for the Admin
 * to approve. The organization setting is put back afterwards.
 */

let modelId: number

test.beforeEach(async () => {
  const api = await apiAs('analyst')
  modelId = (await createModelWithDiagram(api)).modelId
  await api.dispose()
})

async function setSignoff(threatModelSignoff: 'team-attests' | 'security-approves') {
  const api = await apiAs('admin')
  const [organization] = await listAll<{ id: number }>(api, '/api/organizations/')
  const response = await api.patch(`/api/organizations/${organization.id}/`, {
    data: { threatModelSignoff },
  })
  expect(response.ok(), await response.text()).toBe(true)
  await api.dispose()
}

async function chooseSignoff(page: Page, name: RegExp) {
  await page.goto('/settings/organization')
  await page.getByRole('radio', { name }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Organization saved')).toBeVisible()
}

async function confirm(page: Page, dialogName: string, button: string) {
  const dialog = page.getByRole('dialog', { name: dialogName })
  await dialog.getByRole('checkbox', { name: /^I confirm this threat model describes/ }).click()
  await dialog.getByRole('button', { name: button }).click()
  await expect(dialog).toBeHidden()
}

test('the analyst attests v1, and the Admin marks it reviewed', async ({ browser }) => {
  const analyst = await pageAs(browser, 'analyst')
  await analyst.goto(`/threat-models/${modelId}/overview`)
  await analyst.getByRole('button', { name: 'Attest as v1' }).click()
  await expect(analyst.getByRole('dialog', { name: 'Attest as v1' })).toContainText(
    'This is the first version',
  )
  await confirm(analyst, 'Attest as v1', 'Attest')
  await expect(analyst.getByRole('button', { name: 'Attest as v2' })).toBeVisible()

  await analyst.goto(`/threat-models/${modelId}/versions/1`)
  await expect(analyst.getByText('v1, read-only')).toBeVisible()
  await expect(analyst.getByText('Not reviewed')).toBeVisible()
  await expect(analyst.getByRole('button', { name: 'Mark reviewed' })).toHaveCount(0)
  await analyst.context().close()

  const admin = await pageAs(browser, 'admin')
  await admin.goto(`/threat-models/${modelId}/versions/1`)
  await admin.getByRole('button', { name: 'Mark reviewed' }).click()
  const dialog = admin.getByRole('dialog', { name: 'Mark v1 reviewed' })
  await dialog.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(dialog).toBeHidden()
  await expect(admin.getByRole('listitem').filter({ hasText: ADMIN_NAME })).toContainText(
    /No concerns/i,
  )
  await admin.context().close()
})

test.describe('with "Security approves"', () => {
  test.afterEach(async () => {
    await setSignoff('team-attests')
  })

  test('the analyst submits a copy and the Admin approves it as v1', async ({ browser }) => {
    const admin = await pageAs(browser, 'admin')
    await chooseSignoff(admin, /^Security approves/)

    const analyst = await pageAs(browser, 'analyst')
    await analyst.goto(`/threat-models/${modelId}/overview`)
    await expect(analyst.getByRole('button', { name: /^Attest as/ })).toHaveCount(0)
    await analyst.getByRole('button', { name: 'Submit for review' }).click()
    await confirm(analyst, 'Submit for review', 'Submit for review')
    await expect(analyst.getByText('In review').first()).toBeVisible()

    await analyst.goto(`/threat-models/${modelId}/versions/review`)
    await expect(analyst.getByText('Submitted by analyst@precogly.dev')).toBeVisible()
    await expect(analyst.getByRole('button', { name: 'Approve and freeze' })).toHaveCount(0)
    await analyst.context().close()

    await admin.goto(`/threat-models/${modelId}/overview`)
    await admin.getByRole('link', { name: 'Review submitted copy' }).click()
    await admin.getByRole('button', { name: 'Approve and freeze' }).click()
    await expect(admin).toHaveURL(new RegExp(`/threat-models/${modelId}/versions/1$`))
    await expect(admin.getByText('v1, read-only')).toBeVisible()
    await expect(admin.getByText('Approved by a second person')).toBeVisible()

    await chooseSignoff(admin, /^Team attests/)
    await admin.goto(`/threat-models/${modelId}/overview`)
    await expect(admin.getByRole('button', { name: 'Attest as v2' })).toBeVisible()
    await admin.context().close()
  })
})
