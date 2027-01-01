import { expect, test, type Page } from '@playwright/test'
import { apiAs, uniqueName } from '../../../../../e2e/helpers'

const unitName = uniqueName('Imported OU')

async function chooseFile(page: Page, text: string): Promise<void> {
  await page
    .getByLabel(/CSV file/)
    .setInputFiles({ name: 'ous.csv', mimeType: 'text/csv', buffer: Buffer.from(text) })
}

test.afterEach(async () => {
  const api = await apiAs('admin')
  const units: Array<{ id: number; name: string }> = await (await api.get('/api/org-units/')).json()
  for (const unit of units.filter(({ name }) => name === unitName)) {
    await api.delete(`/api/org-units/${unit.id}/`)
  }
  await api.dispose()
})

test('an Admin imports OUs from a CSV file, and exports them', async ({ page }) => {
  await page.goto('/settings/org-units')
  await page.getByRole('button', { name: 'Import' }).click()
  const dialog = page.getByRole('dialog', { name: 'Import OUs' })
  const submit = dialog.getByRole('button', { name: 'Import' })

  await expect(dialog.getByRole('columnheader', { name: 'path' })).toBeVisible()

  await chooseFile(page, `path\n${unitName}\nMissing parent/Team\n`)
  await expect(dialog.getByText(/^Row 3: There is no Missing parent/)).toBeVisible()
  await expect(submit).toBeDisabled()

  await chooseFile(page, `path\n${unitName}\n${unitName}/Team A\n`)
  await expect(dialog.getByText('2 new, 0 changed, 0 already there')).toBeVisible()
  await submit.click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('row').filter({ hasText: unitName })).toBeVisible()

  const exported = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export' }).click()
  expect((await exported).suggestedFilename()).toMatch(/^ou-tree-.*\.csv$/)
})
