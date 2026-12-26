import { expect, test } from '@playwright/test'

import { apiAs, createSystem, itemNamed, pageAs, uniqueName } from '../../../../../e2e/helpers'

/**
 * A risk from writing it to the business's acceptance, on a system of the
 * spec's own: GRC assesses, the Admin approves. The analyst, whose OU has no
 * access to Risk Assessments, sees none of it.
 */

test('GRC writes a risk and submits an assessment, and the Admin approves it', async ({ browser }) => {
  const api = await apiAs('admin')
  const item = await createSystem(api)
  await api.dispose()
  const riskName = uniqueName('Orders are lost')
  const assessmentName = uniqueName('First review')

  const grc = await pageAs(browser, 'grc')
  await test.step('write a risk', async () => {
    await grc.goto(`/portfolio/${item.id}`)
    await grc.getByRole('tab', { name: 'Risk Assessments' }).click()
    await grc.getByRole('button', { name: 'Risk', exact: true }).click()
    const dialog = grc.getByRole('dialog', { name: 'New risk' })
    await dialog.getByRole('textbox', { name: 'Name *' }).fill(riskName)
    await dialog
      .getByRole('textbox', { name: /^Statement/ })
      .fill('A queue fails, so orders are lost and customers leave.')
    await dialog.getByRole('button', { name: 'Add risk' }).click()
    await expect(dialog).toBeHidden()
    await expect(grc.getByRole('heading', { name: riskName })).toBeVisible()
  })

  await test.step('choose a response', async () => {
    await grc.getByRole('button', { name: 'Response', exact: true }).click()
    const dialog = grc.getByRole('dialog', { name: 'Add a response' })
    await dialog.getByRole('combobox', { name: 'Response' }).click()
    await grc.getByRole('option', { name: 'Accept' }).click()
    // Accepting a risk has to say why.
    await expect(dialog.getByRole('button', { name: 'Add response' })).toBeDisabled()
    await dialog.getByRole('textbox', { name: /^Why/ }).fill('A second queue costs more than it saves.')
    await dialog.getByRole('button', { name: 'Add response' }).click()
    await expect(dialog).toBeHidden()
    await expect(grc.getByText('A second queue costs more than it saves.')).toBeVisible()
  })

  await test.step('start, conclude and submit an assessment', async () => {
    await grc.goto(`/portfolio/${item.id}/risk-assessments`)
    await grc.getByRole('link', { name: /^Assessments/ }).click()
    await grc.getByRole('button', { name: 'Assessment', exact: true }).click()
    const start = grc.getByRole('dialog', { name: 'New assessment' })
    await start.getByRole('textbox', { name: 'Name *' }).fill(assessmentName)
    await start.getByRole('button', { name: 'Start' }).click()
    await expect(start).toBeHidden()
    await expect(grc.getByRole('heading', { name: assessmentName })).toBeVisible()
    await expect(grc.getByText(riskName).first()).toBeVisible()

    await grc.getByRole('button', { name: 'Conclude' }).click()
    const conclude = grc.getByRole('dialog', { name: 'Conclude' })
    await conclude.getByRole('radio', { name: 'Acceptable', exact: true }).click()
    await conclude.getByRole('textbox', { name: 'Summary *' }).fill('One risk, and it is accepted.')
    await conclude.getByRole('button', { name: 'Submit for approval' }).click()
    await expect(conclude).toBeHidden()
    await expect(grc.getByText('Waiting for approval')).toBeVisible()
    await expect(grc.getByRole('button', { name: 'Conclude' })).toHaveCount(0)
  })

  const assessmentUrl = grc.url()
  await grc.context().close()

  const admin = await pageAs(browser, 'admin')
  await test.step('the Admin accepts the residual risk', async () => {
    await admin.goto(assessmentUrl)
    await admin.getByRole('button', { name: 'Approve', exact: true }).click()
    const dialog = admin.getByRole('dialog', { name: `Approve "${assessmentName}"` })
    await expect(dialog.getByRole('button', { name: 'Approve' })).toBeDisabled()
    await dialog.getByRole('checkbox', { name: /^I accept the residual risk/ }).click()
    await dialog.getByRole('button', { name: 'Approve' }).click()
    await expect(dialog).toBeHidden()
    await expect(admin.getByText('Approved', { exact: true }).first()).toBeVisible()
    await expect(admin.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)

    await admin.goto('/risk-register')
    await expect(admin.getByRole('row').filter({ hasText: riskName })).toContainText(item.name)
  })
  await admin.context().close()
})

test('the analyst has no Risk Assessments tab and no Risk Register', async ({ browser }) => {
  const api = await apiAs('admin')
  const webApp = await itemNamed(api, 'Web app')
  await api.dispose()

  const analyst = await pageAs(browser, 'analyst')
  await analyst.goto(`/portfolio/${webApp}`)
  await expect(analyst.getByRole('tab', { name: 'Verifications' })).toBeVisible()
  await expect(analyst.getByRole('tab', { name: 'Threat Models' })).toBeVisible()
  await expect(analyst.getByRole('tab', { name: 'Risk Assessments' })).toHaveCount(0)
  await expect(analyst.getByRole('link', { name: 'Portfolio', exact: true }).first()).toBeVisible()
  await expect(analyst.getByRole('link', { name: 'Risk Register' })).toHaveCount(0)
  await analyst.context().close()
})
