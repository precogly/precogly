import { expect, test } from '@playwright/test'

import { apiAs, createModelWithDiagram } from '../../../../../e2e/helpers'

/**
 * The "By Use Case" view of threat analysis: four numbered columns that follow
 * the chain use case, abuse case, threat, control. On a model of the spec's own.
 */

test('the chain runs left to right: use case, abuse case, threat, control', async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId } = await createModelWithDiagram(api)
  await api.dispose()
  await page.goto(`/threat-models/${modelId}/threat-analysis/components`)
  await page.getByRole('tab', { name: 'By Use Case' }).click()
  await expect(page).toHaveURL(/\/threat-analysis\/use-cases$/)

  const useCaseRow = page.getByTestId('use-case-column').getByRole('button', { name: /^Place order/ })
  await test.step('add a use case', async () => {
    await page.getByRole('button', { name: 'Add use case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add use case' })
    await dialog.getByLabel('Name').fill('Place order')
    await dialog.getByRole('button', { name: 'Add use case' }).click()
    await expect(dialog).toBeHidden()
    await expect(useCaseRow).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('abuse-case-column-label')).toHaveText(
      'How Place order can be misused',
    )
  })

  const abuseCaseRow = page
    .getByTestId('abuse-case-column')
    .getByRole('button', { name: /^Card testing/ })
  await test.step('add an abuse case under it', async () => {
    await page.getByRole('button', { name: 'Add abuse case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add abuse case' })
    await dialog.getByLabel('Name').fill('Card testing')
    await dialog.getByRole('button', { name: 'Add abuse case' }).click()
    await expect(dialog).toBeHidden()
    await expect(abuseCaseRow).toHaveAttribute('aria-pressed', 'true')
    await expect(abuseCaseRow).toContainText('No threat')
  })

  await test.step('add the threat it leads to', async () => {
    await page
      .getByTestId('use-case-view-step-3')
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    const dialog = page.getByRole('dialog', { name: 'Add threat' })
    await dialog.getByRole('tab', { name: 'Custom' }).click()
    await dialog.getByRole('textbox', { name: /^Name/ }).fill('Scripted checkout with stolen cards')
    const wholeSystem = dialog.getByRole('checkbox', { name: /whole system/i })
    if (!(await wholeSystem.isChecked())) await wholeSystem.click()
    await dialog.getByRole('button', { name: 'Add threat' }).click()
    await expect(dialog).toBeHidden()
    await expect(abuseCaseRow).not.toContainText('No threat')
  })

  await test.step('its controls fill the fourth column', async () => {
    const threat = page.getByRole('article').filter({ hasText: 'Scripted checkout with stolen cards' })
    await expect(threat).toContainText('Card testing')
    await expect(page.getByText('No controls yet.', { exact: true })).toBeVisible()
    await expect(page.getByTestId('use-case-view-step-4')).toContainText('For T1')
  })

  // Another use case starts the chain over.
  await page.getByTestId('use-case-view-step-1').getByRole('button', { name: 'Add', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add use case' })
  await dialog.getByLabel('Name').fill('Return an order')
  await dialog.getByRole('button', { name: 'Add use case' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('selection-label')).toHaveText('Select an abuse case')
  await expect(page.getByRole('article')).toHaveCount(0)
})
