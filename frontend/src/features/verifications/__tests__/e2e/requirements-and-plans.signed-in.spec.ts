import { expect, test } from '@playwright/test'

import { apiAs, itemNamed, pageAs, uniqueName } from '../../../../../e2e/helpers'

/**
 * On "Web app": the analyst writes a requirement, plans a test of it and
 * records the result, and the Admin reviews that result.
 */

test('a written requirement is tested by a plan, and a passed test alone does not make it Met', async ({ browser }) => {
  const api = await apiAs('admin')
  const itemId = await itemNamed(api, 'Web app')
  await api.dispose()
  const requirementName = uniqueName('Exports are logged')
  const planName = uniqueName('Release check')
  const found = 'Every export left a line in the audit log.'

  const analyst = await pageAs(browser, 'analyst')
  await test.step('write a requirement', async () => {
    await analyst.goto(`/portfolio/${itemId}/verifications/requirements`)
    await analyst.getByRole('button', { name: 'Requirement', exact: true }).click()
    const dialog = analyst.getByRole('dialog', { name: 'New requirement' })
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(requirementName)
    await dialog
      .getByRole('textbox', { name: 'Acceptance criteria, one per line' })
      .fill('Each export names who did it')
    await dialog.getByRole('button', { name: 'Add requirement' }).click()
    await expect(dialog).toBeHidden()
    await expect(analyst.getByText(requirementName).first()).toBeVisible()
  })

  await test.step('make a plan that tests it', async () => {
    await analyst.goto(`/portfolio/${itemId}/verifications/plans`)
    await analyst.getByRole('button', { name: 'Plan', exact: true }).click()
    const dialog = analyst.getByRole('dialog', { name: 'New plan' })
    await dialog.getByRole('textbox', { name: /^Name/ }).fill(planName)
    await dialog.getByRole('textbox', { name: 'Find a requirement or control' }).fill(requirementName)
    await dialog.getByRole('checkbox', { name: new RegExp(requirementName) }).click()
    await dialog.getByRole('button', { name: 'Create plan with 1 test' }).click()
    await expect(dialog).toBeHidden()
    await expect(analyst.getByRole('heading', { name: planName })).toBeVisible()
    await expect(analyst.getByRole('row').filter({ hasText: requirementName })).toContainText(
      'No result yet',
    )
  })

  const planUrl = analyst.url()

  await test.step('record the result', async () => {
    const row = analyst.getByRole('row').filter({ hasText: requirementName })
    await row.getByRole('button', { name: 'Record result' }).click()
    const dialog = analyst.getByRole('dialog', { name: 'Record result' })
    await dialog.getByRole('textbox', { name: 'What this shows' }).fill(found)
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(row).toContainText('Awaiting review')
    await expect(row.getByRole('button', { name: 'Review', exact: true })).toHaveCount(0)
    await expect(analyst.getByText('1 waiting for review')).toBeVisible()
  })
  await analyst.context().close()

  const admin = await pageAs(browser, 'admin')
  await test.step('review it: the test passes, the requirement still has no control', async () => {
    await admin.goto(planUrl)
    const row = admin.getByRole('row').filter({ hasText: requirementName })
    await row.getByRole('button', { name: 'Review', exact: true }).click()
    const review = admin.getByRole('dialog', { name: /^Evidence from / })
    await expect(review).toContainText(found)
    await review.getByRole('radio', { name: 'Accept' }).click()
    await review.getByRole('button', { name: 'Save review' }).click()
    await expect(review).toBeHidden()
    await expect(row).toContainText('Reviewed')
    await expect(row).toContainText('Passed')
    await expect(admin.getByText('1 of 1 reviewed')).toBeVisible()

    await admin.goto(`/portfolio/${itemId}/verifications/requirements`)
    await expect(admin.getByRole('row').filter({ hasText: requirementName })).toContainText('No control')
  })
  await admin.context().close()
})
