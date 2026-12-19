import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

test('a new countermeasure marks a saved guest model as unsaved until download', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
  await page.goto('/guest')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await (await chooser).setFiles(path.resolve('src/features/guest-editor/__tests__/e2e/fixtures/valid-diagram.cdx.json'))
  await expect(page.getByText('Web shop', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Analyze Threats' }).click()
  await expect(page.getByText('Unsaved', { exact: true })).toHaveCount(0)
  await page.getByTestId('guest-threat-row').first().click()
  await page.getByTestId('guest-add-countermeasure').click()
  await page.locator('#countermeasure-name').fill('Validate request input')
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Unsaved', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('dialog').getByRole('button', { name: 'Download', exact: true }).click()
  await download
  await expect(page.getByText('Unsaved', { exact: true })).toHaveCount(0)
})

test('a pending save cannot mark a newly opened guest model unsaved', async ({ page }) => {
  const fixture = await readFile(path.resolve('src/features/guest-editor/__tests__/e2e/fixtures/valid-diagram.cdx.json'), 'utf8')
  await page.addInitScript((content) => {
    const testWindow = window as unknown as Record<string, unknown>
    let opened = 0
    testWindow.showSaveFilePicker = () => { throw new Error('Expected to save to the existing handle') }
    testWindow.showOpenFilePicker = async () => {
      const first = opened++ === 0
      const name = first ? 'web-shop.cdx.json' : 'second-shop.cdx.json'
      return [{
        name,
        getFile: async () => new File([first ? content : content.replaceAll('"Web shop"', '"Second shop"')], name),
        createWritable: async () => ({
          write: async () => {},
          close: () => new Promise<void>((resolve) => { testWindow.releaseGuestSave = resolve }),
        }),
      }]
    }
  }, fixture)

  await page.goto('/guest')
  const open = page.getByRole('button', { name: 'Open', exact: true })
  await open.click()
  await expect(page.getByText('Web shop', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForFunction(() => 'releaseGuestSave' in window)
  await open.click()
  await expect(page.getByText('Second shop', { exact: true })).toBeVisible()
  await page.evaluate(async () => {
    const release = (window as unknown as { releaseGuestSave: () => void }).releaseGuestSave
    release()
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  })
  await expect(page.getByText('Unsaved', { exact: true })).toHaveCount(0)
})
