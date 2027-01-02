import { expect, test, type Page } from '@playwright/test'

import { apiAs, itemNamed, pageAs, uniqueName } from '../../../../../e2e/helpers'

/**
 * The evidence flow on "Web app": the analyst adds a control and proof that it
 * works, cannot review it, and the Admin's acceptance turns it Verified.
 */

async function openControl(page: Page, itemId: number, name: string) {
  await page.goto(`/portfolio/${itemId}/verifications/controls`)
  await page.getByRole('link', { name: new RegExp(name) }).click()
  const drawer = page.getByRole('dialog', { name: new RegExp(name) })
  await expect(drawer).toBeVisible()
  return drawer
}

test('evidence is added by one person and accepted by another, which verifies the control', async ({
  browser,
}) => {
  const api = await apiAs('admin')
  const itemId = await itemNamed(api, 'Web app')
  await api.dispose()
  const controlName = uniqueName('Signed release artifacts')
  const proof = `${controlName}: an unsigned build was refused.`

  const analyst = await pageAs(browser, 'analyst')
  // The new control opens as soon as it is added.
  const added = analyst.getByRole('dialog', { name: new RegExp(controlName) })
  await test.step('the analyst adds an implemented control', async () => {
    await analyst.goto(`/portfolio/${itemId}/verifications/controls`)
    await analyst.getByRole('button', { name: 'Control', exact: true }).click()
    const dialog = analyst.getByRole('dialog', { name: 'Add control' })
    await dialog.getByRole('tab', { name: 'Custom' }).click()
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(controlName)
    await dialog.getByRole('combobox', { name: 'Implementation status' }).click()
    await analyst.getByRole('option', { name: /^Implemented/ }).click()
    await dialog.getByRole('button', { name: 'Add control' }).click()
    await expect(added).toContainText('Not checked')
  })

  await test.step('the analyst adds evidence and is offered no review of it', async () => {
    const drawer = added
    await drawer.getByRole('button', { name: 'Add evidence' }).click()
    const dialog = analyst.getByRole('dialog', { name: 'Add evidence' })
    await dialog.getByRole('textbox', { name: 'What this shows' }).fill(proof)
    await dialog.getByRole('button', { name: 'Add evidence' }).click()
    await expect(dialog).toBeHidden()

    const evidence = drawer.getByRole('region', { name: 'Evidence' })
    await expect(evidence).toContainText(proof)
    await expect(evidence).toContainText('Awaiting review')
    await expect(evidence.getByRole('button', { name: 'Take back' })).toBeVisible()
    await expect(evidence.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0)
    await expect(drawer).toContainText('Not checked')
  })
  await analyst.context().close()

  const admin = await pageAs(browser, 'admin')
  await test.step('the Admin accepts it and the control is Verified', async () => {
    const drawer = await openControl(admin, itemId, controlName)
    const evidence = drawer.getByRole('region', { name: 'Evidence' })
    await evidence.getByRole('button', { name: 'Review', exact: true }).click()
    const review = admin.getByRole('dialog', { name: /^Evidence from / })
    await review.getByRole('radio', { name: 'Accept' }).click()
    await review.getByRole('button', { name: 'Save review' }).click()
    await expect(review).toBeHidden()

    await expect(evidence).toContainText('Accepted')
    await expect(drawer).toContainText('Verified')
    await expect(drawer).toContainText('evidence from')
    // A comment that was not sent is asked about before it is lost.
    await drawer.getByRole('textbox', { name: 'Comment' }).fill('Looks good')
    await admin.keyboard.press('Escape')
    await admin.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click()
    await expect(admin.getByRole('row').filter({ hasText: controlName })).toContainText('Verified')
  })
  await admin.context().close()
})
