import { expect, test, type Page } from '@playwright/test'

import { apiAs, createModelWithDiagram, uniqueName } from '../../../../../e2e/helpers'

/**
 * Reviewing what changed since a version, the blueprint switcher and the tab
 * addresses of the model page, on a model of the spec's own.
 */

let modelId: number

test.beforeEach(async () => {
  const api = await apiAs('admin')
  modelId = (await createModelWithDiagram(api)).modelId
  await api.dispose()
})

async function addWholeSystemThreat(page: Page, name: string) {
  await page.goto(`/threat-models/${modelId}/threat-analysis/components`)
  await page.getByTestId('analysis-tree').getByRole('button', { name: /^Collapse System System/ }).click()
  await page.getByRole('button', { name: 'Threat', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add threat' })
  await dialog.getByRole('tab', { name: 'Custom' }).click()
  await dialog.getByRole('textbox', { name: /^Name/ }).fill(name)
  await dialog.getByRole('button', { name: 'Add threat' }).click()
  await expect(dialog).toBeHidden()
}

test('the working copy is compared with the last version', async ({ page }) => {
  const threatName = uniqueName('Logs can be edited')
  await page.goto(`/threat-models/${modelId}/overview`)
  await page.getByRole('button', { name: 'Attest as v1' }).click()
  const sign = page.getByRole('dialog', { name: 'Attest as v1' })
  await sign.getByRole('checkbox', { name: /^I confirm/ }).click()
  await sign.getByRole('button', { name: 'Attest' }).click()
  await expect(sign).toBeHidden()
  await expect(page.getByRole('link', { name: 'Compare with v1' })).toHaveCount(0)

  await addWholeSystemThreat(page, threatName)
  await page.getByRole('link', { name: 'Compare with v1' }).click()
  await expect(page).toHaveURL(new RegExp(`/versions/1\\?compare=working$`))
  await expect(page.getByRole('region', { name: /threats/i }).filter({ hasText: threatName })).toContainText('Added')

  // The picker leads back to the working copy.
  await page.getByRole('button', { name: 'Version' }).click()
  await page.getByRole('menuitem', { name: 'Working copy' }).click()
  await expect(page).toHaveURL(new RegExp(`/threat-models/${modelId}/overview$`))
  await expect(page.getByText(/Attested, changed since/).first()).toBeVisible()
})

test('a second blueprint shows the switcher, and can be deleted again', async ({ page }) => {
  const blueprintName = uniqueName('Plant network view')
  await page.goto(`/threat-models/${modelId}/overview`)
  await expect(page.getByTestId('blueprint-switcher')).toHaveCount(0)
  await page.getByRole('button', { name: 'Model details', exact: true }).click()
  await page.getByRole('button', { name: 'Manage blueprints' }).click()

  const manage = page.getByTestId('manage-blueprints')
  await manage.getByRole('button', { name: /Add blueprint/ }).click()
  await manage.getByLabel('Name').fill(blueprintName)
  await manage.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Data flow' }).click()
  await page.keyboard.press('Escape')
  await manage.getByRole('button', { name: /^(Add|Save)/ }).click()
  const row = manage.getByTestId('blueprint-row').filter({ hasText: blueprintName })
  await expect(row).toBeVisible()
  await manage.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'Model details' }).getByRole('button', { name: 'Close' }).click()

  const switcher = page.getByTestId('blueprint-switcher').first()
  await switcher.click()
  await page.getByRole('menuitemradio', { name: blueprintName }).click()
  await expect(switcher).toContainText(blueprintName)
  await expect(page).toHaveURL(/blueprint=\d+/)

  // Blueprints are managed under Model details.
  await page.getByRole('button', { name: 'Model details', exact: true }).click()
  await page.getByRole('button', { name: 'Manage blueprints' }).click()
  await row.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('The blueprint is empty.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete blueprint' }).click()
  await expect(row).toHaveCount(0)
  await manage.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'Model details' }).getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTestId('blueprint-switcher')).toHaveCount(0)
})

test('each tab has its own address, and Back and Forward move between tabs', async ({ page }) => {
  const modelPath = `/threat-models/${modelId}`
  await page.goto(modelPath)
  await expect(page).toHaveURL(new RegExp(`${modelPath}/overview$`))

  await page.getByRole('tab', { name: /^Threat Analysis/ }).click()
  await expect(page).toHaveURL(new RegExp(`${modelPath}/threat-analysis/components$`))
  await page.getByRole('tab', { name: 'Reports' }).click()
  await expect(page).toHaveURL(new RegExp(`${modelPath}/reports$`))

  await page.reload()
  await expect(page.getByRole('tab', { name: 'Reports' })).toHaveAttribute('aria-selected', 'true')
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${modelPath}/threat-analysis/components$`))
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`${modelPath}/overview$`))
  await page.goForward()
  await expect(page.getByRole('tab', { name: /^Threat Analysis/ })).toHaveAttribute('aria-selected', 'true')

  // An unknown tab goes to the overview.
  await page.goto(`${modelPath}/no-such-tab`)
  await expect(page).toHaveURL(new RegExp(`${modelPath}/overview$`))
})
