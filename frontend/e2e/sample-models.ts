import { expect, type Page } from '@playwright/test'

/** The seeded sample models and the portfolio items they sit on (backend seed.py). */
export const AWS_SAMPLE = { itemName: 'Web app', modelName: 'Sample AWS Serverless Web App' }

/** Opens a model the way a person does: Portfolio, the item, its Threat Models tab. */
export async function openThreatModel(page: Page, { itemName, modelName }: typeof AWS_SAMPLE): Promise<void> {
  await page.goto('/')
  await expect(page).not.toHaveURL(/\/login/)
  await page.getByRole('link', { name: itemName, exact: true }).click()
  await page.getByRole('tab', { name: 'Threat Models' }).click()
  await page.getByRole('link', { name: modelName, exact: true }).click()
}
