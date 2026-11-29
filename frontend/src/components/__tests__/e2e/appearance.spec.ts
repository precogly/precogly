import { expect, test, type Page } from '@playwright/test'

async function selectAppearance(page: Page, mode: 'Light' | 'Dark' | 'Automatic') {
  await page.getByRole('button', { name: 'Appearance', exact: true }).click()
  await page.getByRole('menuitemradio', { name: mode, exact: true }).click()
}

test('keeps explicit appearance across pages and reloads', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/login')
  await selectAppearance(page, 'Dark')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')

  await page.goto('/guest')
  await page.reload()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')

  await page.emulateMedia({ colorScheme: 'dark' })
  await selectAppearance(page, 'Light')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
})

test('updates Automatic appearance when the system preference changes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')

  await selectAppearance(page, 'Light')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
  await selectAppearance(page, 'Automatic')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')

  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
})
