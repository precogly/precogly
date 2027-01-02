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
  await expect(card(page, name)).toBeVisible()

  await page.getByRole('tab', { name: 'Table View' }).click()
  await expect(page).toHaveURL(/\/threat-analysis\/table$/)
  await page.getByRole('textbox', { name: 'Search threats' }).fill('incident')
  await expect(page.getByRole('row').filter({ hasText: name })).toContainText('Whole system')
  await page.getByRole('textbox', { name: 'Search threats' }).fill('zzz-no-such-threat')
  await expect(page.getByText('No threat matches.')).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(/\/threat-analysis\/components$/)
  await page.goForward()
  await page.getByRole('button', { name }).click()
  await expect(page).toHaveURL(new RegExp(`/threat-models/${modelId}/threats/T1$`))
  await expect(card(page, name)).toBeVisible()
})

test('a component, a zone and a flow are renamed, and the diagram keeps the new names', async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId: ownModelId, diagramId } = await createModelWithDiagram(api)
  const names = async (path: string) =>
    ((await (await api.get(`/api/${path}/?threat_model=${ownModelId}`)).json()).results as {
      name?: string
      label?: string
    }[]).map((row) => row.name ?? row.label)
  const [zoneName] = await names('zones')

  // The editor has the diagram in its cache when the names change.
  await page.goto(`/threat-models/${ownModelId}/diagrams/${diagramId}`)
  await expect(page.locator('.react-flow__node-process', { hasText: 'Lambda' })).toBeVisible()
  await page.getByRole('button', { name: 'Analyze Threats' }).click()
  const tree = page.getByTestId('analysis-tree')

  const rename = async (row: ReturnType<Page['locator']>, name: string) => {
    await row.click()
    await tree.getByRole('button', { name: 'Details', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: 'Name' }).fill(name)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      tree.locator('[data-tree-key]').filter({ has: page.getByRole('button', { name: 'Details', exact: true }) })
    ).toContainText(name)
  }
  await rename(tree.getByText('Lambda', { exact: true }), 'Resize images')
  await rename(tree.locator('[data-tree-key^="zone-"]').first(), 'Company account')
  await rename(tree.locator('[data-tree-key^="flow-"]').first(), 'Upload photo')

  await page.goBack()
  const component = page.locator('.react-flow__node-process', { hasText: 'Resize images' })
  await expect(component).toBeVisible()
  await expect(page.locator('.react-flow__node-trustZone', { hasText: 'Company account' })).toBeVisible()

  await test.step('saving the diagram does not bring the old names back', async () => {
    await component.click()
    await page.getByRole('textbox', { name: 'Description' }).first().fill('Makes thumbnails')
    await page.getByRole('button', { name: 'Analyze Threats' }).click()
    await expect(tree.getByText('Resize images', { exact: true })).toBeVisible()
    expect(await names('components')).toContain('Resize images')
    expect(await names('zones')).toContain('Company account')
    expect(await names('zones')).not.toContain(zoneName)
    expect(await names('flows')).toContain('Upload photo')
  })
  await api.dispose()
})

test('a threat is linked to a ticket', async ({ page }) => {
  await openAnalysis(page)
  await page.getByRole('button', { name: 'Threat', exact: true }).click()
  const adding = page.getByRole('dialog', { name: 'Add threat' })
  await adding.getByRole('tab', { name: 'Custom' }).click()
  await adding.getByRole('textbox', { name: /^Name/ }).fill('Stolen session')
  await adding.getByRole('button', { name: 'Add threat' }).click()

  const openDetails = () =>
    card(page, 'Stolen session').getByRole('button', { name: 'Details', exact: true }).click()
  const details = page.getByRole('dialog', { name: /^T1 / })
  const references = details.getByRole('region', { name: 'External references' })
  await openDetails()
  await references.getByRole('button', { name: 'Reference' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add external reference' })
  await dialog.getByRole('textbox', { name: 'Source' }).fill('jira')
  await dialog.getByRole('textbox', { name: 'ID' }).fill('SEC-12')
  await dialog.getByRole('button', { name: 'Add' }).click()
  await expect(references).toContainText('jira SEC-12')

  // The reference is saved already. The form is still open, and saves the rest.
  await details.getByRole('textbox', { name: /^Name/ }).fill('Stolen session cookie')
  await details.getByRole('button', { name: 'Save' }).click()
  await expect(details).toBeHidden()
  await page.reload()
  await page.getByRole('button', { name: /^T1 Stolen session cookie/ }).click()
  await openDetails()
  await expect(references).toContainText('jira SEC-12')
})

test('a dialog keeps Save in view and asks before it drops changes', async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId } = await createModelWithDiagram(api)
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto(`/threat-models/${modelId}/threat-analysis/components`)
  await page.getByTestId('analysis-tree').getByText('Lambda', { exact: true }).click()
  await page.getByRole('button', { name: 'Threat', exact: true }).click()
  const adding = page.getByRole('dialog', { name: 'Add threat' })
  await adding.getByRole('tab', { name: 'Custom' }).click()
  await adding.getByRole('textbox', { name: /^Name/ }).fill('Stolen key')
  await adding.getByRole('button', { name: 'Add threat' }).click()
  await expect(adding).toBeHidden()

  await card(page, 'Stolen key').getByRole('button', { name: 'Details', exact: true }).click()
  const details = page.getByRole('dialog', { name: /^T1 / })
  const question = page.getByRole('alertdialog', { name: 'Discard changes?' })
  const name = details.getByRole('textbox', { name: /^Name/ })
  await expect(details.getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 })

  await name.fill('Leaked key')
  await page.keyboard.press('Escape')
  await question.getByRole('button', { name: 'Keep editing' }).click()
  await expect(name).toHaveValue('Leaked key')

  // Clicking beside the dialog asks too.
  await page.mouse.click(5, 300)
  await question.getByRole('button', { name: 'Discard' }).click()
  await expect(details).toBeHidden()
  await expect(card(page, 'Stolen key')).toBeVisible()

  // Back to what it was: nothing to ask.
  await card(page, 'Stolen key').getByRole('button', { name: 'Details', exact: true }).click()
  await name.fill('Leaked key')
  await name.fill('Stolen key')
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
})

test('the open threat survives a change of view, and Remove only detaches its control', async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId } = await createModelWithDiagram(api)
  await page.goto(`/threat-models/${modelId}/threat-analysis/components`)
  await page.getByTestId('analysis-tree').getByText('Lambda', { exact: true }).click()
  await page.getByRole('button', { name: 'Threat', exact: true }).click()
  const adding = page.getByRole('dialog', { name: 'Add threat' })
  await adding.getByRole('tab', { name: 'Custom' }).click()
  await adding.getByRole('textbox', { name: /^Name/ }).fill('Stolen key')
  await adding.getByRole('button', { name: 'Add threat' }).click()
  await expect(card(page, 'Stolen key')).toContainText('It has no controls yet.')

  await page.getByRole('region', { name: 'Controls' }).getByRole('button', { name: 'Control', exact: true }).click()
  const control = page.getByRole('dialog', { name: 'Add control to T1' })
  await control.getByRole('tab', { name: 'Custom' }).click()
  await control.getByRole('textbox', { name: /^Name/ }).fill('Rotate keys')
  await control.getByRole('button', { name: 'Create and add' }).click()
  await expect(card(page, 'Stolen key')).toContainText('is only proposed.')

  await page.getByRole('combobox', { name: 'Severity of T1' }).click()
  await page.getByRole('option', { name: 'High' }).click()
  await expect(page.getByRole('combobox', { name: 'Severity of T1' })).toHaveText('High')

  // The views share what is open.
  await page.getByRole('tab', { name: 'Table View' }).click()
  await expect(page.locator('tr[data-threat-number="T1"]')).toHaveAttribute('aria-current', 'true')
  await page.getByRole('tab', { name: 'By Use Case' }).click()
  await page.getByRole('tab', { name: 'Component View' }).click()
  await expect(card(page, 'Stolen key')).toContainText('is only proposed.')

  // A control's details lead back to its threat.
  const controls = page.getByRole('region', { name: 'Controls' })
  await controls.getByRole('button', { name: 'Details', exact: true }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'T1', exact: true }).click()
  await expect(page).toHaveURL(/\/threats\/T1$/)
  await expect(page.getByRole('dialog')).toBeHidden()
  // The same link once more, now that the address is that of the threat.
  await controls.getByRole('button', { name: 'Details', exact: true }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'T1', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await controls.getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.getByText('Nothing uses it now.')).toBeVisible()
  await expect(card(page, 'Stolen key')).toContainText('It has no controls yet.')
})
