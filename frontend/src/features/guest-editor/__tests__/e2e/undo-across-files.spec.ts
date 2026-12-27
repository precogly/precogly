import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const FIXTURES = path.resolve('src/features/guest-editor/__tests__/e2e/fixtures')

async function openFixture(page: Page, name: string) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await chooser).setFiles(path.join(FIXTURES, name))
}

async function dragFirstProcess(page: Page) {
  const box = await page.locator('.react-flow__node-process').first().boundingBox()
  if (!box) throw new Error('No process node on the canvas')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y + 60, { steps: 8 })
  await page.mouse.up()
}

test('opening a file clears the undo and redo history of the previous one (#792)', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
  await page.goto('/guest')
  const title = page.getByRole('heading', { level: 1 })
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  const redo = page.getByRole('button', { name: 'Redo', exact: true })
  const webServer = page.locator('.react-flow__node').filter({ hasText: 'Web Server' })

  await openFixture(page, 'backend-export.cdx.json')
  await expect(title).toHaveText('Reference model')
  await expect(webServer).toHaveCount(0)

  // Two edits and one undo leave entries in both stacks.
  await dragFirstProcess(page)
  await dragFirstProcess(page)
  await undo.click()
  await expect(undo).toBeEnabled()
  await expect(redo).toBeEnabled()

  await openFixture(page, 'valid-diagram.cdx.json')
  await expect(title).toHaveText('Web shop')
  await expect(webServer).not.toHaveCount(0)
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()

  await page.keyboard.press('Control+z')
  await expect(webServer).not.toHaveCount(0)
  await expect(page.getByText('Unsaved', { exact: true })).toHaveCount(0)

  // The new file has a working history of its own.
  await dragFirstProcess(page)
  await expect(undo).toBeEnabled()
})
