import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function exportPng(page: Page, appearance: 'Light' | 'Dark', transparent = false) {
  await page.getByRole('button', { name: 'Export Image' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export Image' })
  await dialog.getByRole('radio', { name: appearance, exact: true }).click()
  await dialog.getByRole('checkbox', { name: 'Transparent background' }).setChecked(transparent)
  const downloading = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  const path = await (await downloading).path()
  if (!path) throw new Error('PNG was not saved')
  const png = await readFile(path, 'base64')
  await expect(dialog).toBeHidden()
  await expect(page.locator('[data-dfd-export]')).toHaveCount(0)
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return Array.from(context.getImageData(0, 0, 1, 1).data)
  }, png)
}

test('exports the chosen PNG appearance and preserves transparency', async ({ page }) => {
  await page.goto('/guest')
  await page.getByText('Process', { exact: true }).first().click()
  await expect(page.locator('.react-flow__node')).toHaveCount(1)

  expect(await exportPng(page, 'Dark')).toEqual([23, 27, 36, 255])
  expect((await exportPng(page, 'Dark', true))[3]).toBe(0)

  await page.evaluate(() => document.documentElement.classList.add('dark'))
  expect(await exportPng(page, 'Light')).toEqual([255, 255, 255, 255])
})
