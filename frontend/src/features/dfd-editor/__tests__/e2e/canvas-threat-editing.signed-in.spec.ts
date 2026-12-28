import { expect, test } from '@playwright/test'

import { apiAs, createModelWithDiagram, uniqueName } from '../../../../../e2e/helpers'

/**
 * Threats from the diagram: the side panel of a shape has the same cards and
 * forms as Threat Analysis. On a model of the spec's own.
 */

test("a shape's panel adds a threat and a control, renames it and sets it aside", async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId, diagramId } = await createModelWithDiagram(api)
  await api.dispose()
  const controlName = uniqueName('Signed configuration')

  await page.goto(`/threat-models/${modelId}/diagrams/${diagramId}`)
  await page.locator('.react-flow__node-process', { hasText: 'Lambda' }).click()
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Lambda')

  await test.step('add a suggested threat', async () => {
    await page.getByRole('button', { name: /^Threat \d+ suggested$/ }).click()
    const dialog = page.getByRole('dialog', { name: 'Add threat' })
    await dialog.getByRole('checkbox', { name: 'Lambda Code Injection' }).click()
    await dialog.getByRole('button', { name: 'Add threat' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'T1 Lambda Code Injection' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  const card = page.getByRole('article').filter({ hasText: 'T1' })

  await test.step('give it a control', async () => {
    await page.getByRole('button', { name: 'Control', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add control to T1' })
    await dialog.getByRole('tab', { name: 'Custom' }).click()
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(controlName)
    await dialog.getByRole('button', { name: 'Create and add' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('article').filter({ hasText: controlName })).toContainText('Proposed')
  })

  await test.step('change its status on the card, and the rest under Edit', async () => {
    const controlCard = page.getByRole('article').filter({ hasText: controlName })
    await controlCard.getByRole('combobox', { name: /^Implementation status of C/ }).click()
    await page.getByRole('option', { name: /^In progress/ }).click()
    await expect(controlCard).toContainText('In progress')

    // The messages cover the card's buttons, and stay for as long as the pointer
    // is over them, which is where choosing the status left it.
    await page.mouse.move(0, 0)
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
    await controlCard.getByRole('button', { name: 'Edit', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: /^Edit C/ })
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(`${controlName} v2`)
    await dialog.getByRole('button', { name: /^More details/ }).click()
    await dialog.getByRole('spinbutton', { name: 'Effectiveness (%)' }).fill('80')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(controlCard).toContainText(`${controlName} v2`)
    await expect(controlCard).toContainText('In progress')
  })

  await test.step('rename it', async () => {
    await card.getByRole('button', { name: 'Edit', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Edit T1' })
    await dialog.getByRole('textbox', { name: /^Name/ }).fill('Injected event runs as code')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByRole('button', { name: 'T1 Injected event runs as code' })).toBeVisible()
  })

  await test.step('set it aside and bring it back', async () => {
    await page.getByRole('combobox', { name: 'Triage of T1' }).click()
    await page.getByRole('option', { name: 'Eliminate' }).click()
    const dialog = page.getByRole('dialog', { name: 'Triage T1' })
    await dialog.getByRole('textbox', { name: 'Rationale' }).fill('The function is being removed.')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()

    await page.getByRole('button', { name: 'Show 1 set aside' }).click()
    await expect(card).toContainText('The function is being removed.')
    await page.getByRole('combobox', { name: 'Triage of T1' }).click()
    await page.getByRole('option', { name: 'Open' }).click()
    await expect(page.getByRole('button', { name: /set aside$/ })).toHaveCount(0)
  })

  await test.step('"Analyze Threats" opens the analysis on the same shape', async () => {
    await page.getByRole('button', { name: 'Analyze Threats' }).click()
    await expect(page).toHaveURL(new RegExp(`/threat-models/${modelId}/threat-analysis/components$`))
    await expect(page.getByRole('region', { name: 'Threats' })).toContainText('Lambda')
    await expect(page.getByRole('article').filter({ hasText: 'Injected event runs as code' })).toBeVisible()
  })
})
