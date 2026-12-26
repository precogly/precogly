import { expect, test, type Page } from '@playwright/test'

import { apiAs, createModelWithDiagram, uniqueName } from '../../../../../e2e/helpers'

/**
 * Threat analysis on a threat model of the spec's own, on "Web app": add
 * threats from the library and by hand, link a control the item already has,
 * set a threat aside, and follow links to threats.
 */

let modelId: number

test.beforeEach(async () => {
  const api = await apiAs('admin')
  modelId = (await createModelWithDiagram(api)).modelId
  await api.dispose()
})

async function openAnalysis(page: Page) {
  await page.goto(`/threat-models/${modelId}/threat-analysis/components`)
  await expect(page.getByTestId('analysis-tree')).toBeVisible()
}

const card = (page: Page, name: string) => page.getByRole('article').filter({ hasText: name })

test('threats are added, given a control, set aside and opened by their links', async ({ page }) => {
  const customName = uniqueName('Poisoned build layer')
  const rationale = 'The account limit caps what this can cost.'
  await openAnalysis(page)
  await page.getByTestId('analysis-tree').getByRole('button', { name: /^Lambda AWS Lambda/ }).click()

  await test.step('add two suggested threats from the library', async () => {
    await page.getByRole('button', { name: 'Threat', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add threat' })
    await dialog.getByRole('checkbox', { name: 'Lambda Code Injection' }).click()
    await dialog.getByRole('checkbox', { name: 'Lambda Resource Exhaustion' }).click()
    await dialog.getByRole('button', { name: 'Add 2 threats' }).click()
    await expect(dialog).toBeHidden()
    await expect(card(page, 'Lambda Code Injection')).toContainText('T1')
    await expect(card(page, 'Lambda Resource Exhaustion')).toContainText('T2')
  })

  await test.step('add a custom threat', async () => {
    await page.getByRole('button', { name: 'Threat', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add threat' })
    await dialog.getByRole('tab', { name: 'Custom' }).click()
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(customName)
    await dialog.getByRole('button', { name: 'Add threat' }).click()
    await expect(dialog).toBeHidden()
    await expect(card(page, customName)).toContainText('T3')
  })

  const controls = page.getByRole('region', { name: 'Controls' })

  await test.step('add a control the item inherits', async () => {
    await page.getByRole('button', { name: /^T1 Lambda Code Injection/ }).click()
    await expect(controls).toContainText('No controls yet.')
    await controls.getByRole('button', { name: 'Control', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Add control to T1' })
    await dialog.getByRole('checkbox', { name: /TLS\/SSL Encryption/ }).click()
    await dialog.getByRole('button', { name: 'Add control' }).click()
    await expect(dialog).toBeHidden()
    await expect(controls).toContainText('TLS/SSL Encryption')
    await expect(controls).toContainText('from Online services')
  })

  await test.step('accept a threat: it needs a rationale and moves to "set aside"', async () => {
    await page.getByRole('button', { name: /^T2 Lambda Resource Exhaustion/ }).click()
    await page.getByRole('combobox', { name: 'Triage of T2' }).click()
    await page.getByRole('option', { name: 'Accept' }).click()
    const dialog = page.getByRole('dialog', { name: 'Triage T2' })
    await dialog.getByLabel('Rationale').fill(rationale)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()

    const setAside = page.getByRole('button', { name: '1 set aside' })
    await expect(setAside).toBeVisible()
    if ((await setAside.getAttribute('aria-expanded')) !== 'true') await setAside.click()
    await expect(card(page, 'Lambda Resource Exhaustion')).toContainText('Accept')
    await expect(card(page, 'Lambda Resource Exhaustion')).toContainText(rationale)
  })

  await test.step("a threat's link opens it", async () => {
    await page.goto(`/threat-models/${modelId}/threats/T1`)
    await expect(page.getByRole('button', { name: /^T1 Lambda Code Injection/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await expect(controls).toContainText('TLS/SSL Encryption')
  })

  await test.step('a link to a threat that is gone says so', async () => {
    await page.goto(`/threat-models/${modelId}/threats/T999`)
    await expect(page.getByRole('status').filter({ hasText: 'T999' })).toHaveText(
      'T999 is no longer in this threat model.',
    )
    await expect(card(page, 'Lambda Code Injection')).toBeVisible()
  })
})

test('a whole-system threat is found in the table, and each view has its own address', async ({ page }) => {
  const name = uniqueName('No incident response plan')
  await openAnalysis(page)
  await page.getByTestId('analysis-tree').getByRole('button', { name: /^Collapse System System/ }).click()
  await page.getByRole('button', { name: 'Threat', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add threat' })
  await dialog.getByRole('tab', { name: 'Custom' }).click()
  await dialog.getByRole('textbox', { name: /^Name/ }).fill(name)
  await dialog.getByRole('button', { name: 'Add threat' }).click()
  await expect(dialog).toBeHidden()
  await expect(card(page, name)).toContainText('The whole system')

  await page.getByRole('tab', { name: 'Table View' }).click()
  await expect(page).toHaveURL(/\/threat-analysis\/table$/)
  await page.getByRole('textbox', { name: 'Search threats' }).fill('incident')
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('T1')
  await page.getByRole('textbox', { name: 'Search threats' }).fill('zzz-no-such-threat')
  await expect(page.getByText('No threat matches.')).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/threat-analysis\/components$/)
  await page.goForward()
  await page.getByRole('button', { name }).click()
  await expect(page).toHaveURL(new RegExp(`/threat-models/${modelId}/threats/T1$`))
  await expect(card(page, name)).toBeVisible()
})
