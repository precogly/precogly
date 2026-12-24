import { test, expect, type Page } from '@playwright/test'
import path from 'path'
import { fileURLToPath } from 'url'

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')

function readPositions(page: Page) {
  return page
    .locator('.react-flow__node')
    .evaluateAll((nodes) => nodes.map((node) => `${node.dataset.id} ${node.style.transform}`).sort())
}

/** Open the sample diagram: a web server and a database inside a zone, among others. */
async function openSample(page: Page) {
  // Without the File System Access API the editor uses a file input, which Playwright can fill.
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
  await page.goto('/guest')
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open' }).click()
  await (await fileChooserPromise).setFiles(path.join(FIXTURES, 'valid-diagram.cdx.json'))
  await expect(page.locator('.react-flow__node').first()).toBeVisible()
}

test('each auto layout shortcut moves the elements and one undo restores them', async ({ page }) => {
  await openSample(page)
  const before = await readPositions(page)

  const layouts = [
    ['1', 'Left to right'],
    ['2', 'Compact'],
    ['3', 'Tree'],
    ['4', 'Top to bottom'],
    ['5', 'Organic'],
  ]
  for (const [digit, name] of layouts) {
    await page.keyboard.press(`Alt+${digit}`)
    await expect(page.getByText(`${name} layout applied`, { exact: true })).toBeVisible({ timeout: 15_000 })
    await expect.poll(() => readPositions(page)).not.toEqual(before)

    await page.keyboard.press('Control+z')
    await expect.poll(() => readPositions(page)).toEqual(before)
  }

  await page.keyboard.press('?')
  await expect(page.getByRole('dialog').getByText(/^Auto layout: /)).toHaveCount(layouts.length)
})

test('the Layout menu lays out the diagram and aligns the selected elements', async ({ page }) => {
  await openSample(page)
  const before = await readPositions(page)
  const layoutMenu = page.getByRole('button', { name: 'Layout', exact: true })

  await layoutMenu.click()
  await expect(page.getByRole('menuitem', { name: /^Align/ })).toBeDisabled()
  await page.getByRole('menuitem', { name: /^Compact/ }).click()
  await expect(page.getByText('Compact layout applied')).toBeVisible({ timeout: 15_000 })
  await page.keyboard.press('Control+z')
  await expect.poll(() => readPositions(page)).toEqual(before)

  await page.keyboard.press('Control+a')
  await layoutMenu.click()
  await page.getByRole('menuitem', { name: 'Align' }).click()
  await page.getByRole('menuitem', { name: 'Left', exact: true }).click()
  await expect.poll(() => readPositions(page)).not.toEqual(before)
  // Shortcuts are ignored while a menu is open, and it takes a moment to fade out
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect.poll(() => readPositions(page)).toEqual(before)

  await page.getByRole('button', { name: '3D' }).click()
  await layoutMenu.click()
  await expect(page.getByRole('menuitem', { name: /^Compact/ })).toBeDisabled()
})

test('the Layout menu switches the notation', async ({ page }) => {
  await openSample(page)
  const layoutMenu = page.getByRole('button', { name: 'Layout', exact: true })

  await layoutMenu.click()
  await expect(page.getByRole('menuitemradio', { name: 'Yourdon' })).toBeChecked()
  await page.getByRole('menuitemradio', { name: 'DFD3' }).click()

  await layoutMenu.click()
  await expect(page.getByRole('menuitemradio', { name: 'DFD3' })).toBeChecked()
})
