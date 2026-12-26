import { expect, test } from '@playwright/test'

import { AWS_SAMPLE, openThreatModel } from '../../../../../e2e/sample-models'

/**
 * Smoke test for the signed-in harness: the storage state from
 * e2e/global-setup.ts gets a seeded user past the login wall, to a sample
 * model through its portfolio item, and back through the breadcrumb.
 */
test('a seeded user opens a sample model from its item and goes back', async ({ page }) => {
  await openThreatModel(page, AWS_SAMPLE)
  await expect(page).toHaveURL(/\/threat-models\/\d+/)

  await page.getByRole('link', { name: AWS_SAMPLE.itemName, exact: true }).click()
  await expect(page).toHaveURL(/\/portfolio\/\d+\/threat-models$/)
  await expect(page.getByRole('link', { name: AWS_SAMPLE.modelName, exact: true })).toBeVisible()
})
