import { expect, test } from '@playwright/test'

/**
 * The Risk Register, which lists the risks of every item, with the seeded
 * risks of "Web app". Reads only.
 */

const OUTAGE = 'An AWS region outage stops orders'
const LEAK = 'Customer orders become public'

test('the register is filtered, keeps its filters in the address and opens a risk', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Risk Register' }).click()
  await expect(page.getByRole('heading', { name: 'Risk Register' })).toBeVisible()
  const row = (name: string) => page.getByRole('row').filter({ hasText: name })
  await expect(row(LEAK)).toContainText('Web app')
  await expect(row(OUTAGE)).toContainText('Head of Operations')

  await page.getByRole('combobox', { name: 'Owner' }).click()
  await page.getByRole('option', { name: 'Owner: Head of Operations' }).click()
  await expect(row(OUTAGE)).toBeVisible()
  await expect(row(LEAK)).toHaveCount(0)

  // The address carries the filter to someone else.
  await expect(page).toHaveURL(/owner=/)
  await page.reload()
  await expect(row(OUTAGE)).toBeVisible()
  await expect(row(LEAK)).toHaveCount(0)

  await page.getByRole('link', { name: OUTAGE }).click()
  await expect(page.getByRole('heading', { name: OUTAGE })).toBeVisible()
  await expect(page).toHaveURL(/\/portfolio\/\d+\/risk-assessments\//)
  await expect(page.getByText('A second region costs more than a day of orders.')).toBeVisible()
})

test('a risk that is gone says so', async ({ page }) => {
  await page.goto('/risks/999999')
  await expect(page.getByText(/doesn't exist|no longer/)).toBeVisible()
})
