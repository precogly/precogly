import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'

import { apiAs, itemNamed, listAll, ok, uniqueName } from '../../../../../e2e/helpers'

/**
 * An Admin uploads a pack, says where it applies, and takes it off again on the
 * item's page. The pack and the item are this spec's own.
 */

const slug = uniqueName('e2e-pack').replace(' ', '-').toLowerCase()
const packName = `E2E pack ${slug}`
const itemName = uniqueName('E2E pack item')

/** A components pack with one component, linking to the packs in libraries/packs. */
function packArchive(): Buffer {
  const folder = mkdtempSync(path.join(tmpdir(), 'e2e-pack-'))
  mkdirSync(path.join(folder, slug))
  writeFileSync(
    path.join(folder, slug, 'pack.yaml'),
    `pack:
  slug: ${slug}
  name: "${packName}"
  version: 2026.1.1.1
  pack_type: components
  description: Made by a browser test.
  author: Test
  links_to: [stride-taxonomy, demo-asvs]
`
  )
  writeFileSync(
    path.join(folder, slug, 'components.yaml'),
    `components:
  - id: ${slug}-queue
    name: ${slug} queue
    type: process
    description: A queue.
`
  )
  const archive = path.join(folder, 'pack.tar.gz')
  execFileSync('tar', ['-czf', archive, '-C', folder, slug])
  return readFileSync(archive)
}

test.beforeEach(async () => {
  const api = await apiAs('admin')
  const parent = await itemNamed(api, 'Online services')
  const types = await listAll<{ id: number; name: string }>(api, '/api/portfolio-item-types/')
  await ok(
    await api.post('/api/portfolio-items/', {
      data: {
        name: itemName,
        parent,
        type: types.find((type) => type.name === 'System')!.id,
      },
    })
  )
  await api.dispose()
})

test.afterEach(async () => {
  const api = await apiAs('admin')
  await api.delete(`/api/portfolio-items/${await itemNamed(api, itemName)}/`)
  const packs = await listAll<{ id: number; slug: string }>(api, '/api/packs/')
  const own = packs.find((pack) => pack.slug === slug)
  if (own) await api.delete(`/api/packs/${own.id}/`)
  await api.dispose()
})

test('an Admin uploads a pack, sets it on an item and removes it there', async ({ page }) => {
  await test.step('upload it, with the packs it links to shown', async () => {
    await page.goto('/libraries')
    await expect(page.getByRole('region', { name: 'Taxonomies' })).toBeVisible()
    await page.getByRole('button', { name: 'Upload pack' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'pack.tar.gz',
      mimeType: 'application/gzip',
      buffer: packArchive(),
    })
    await expect(dialog.getByTestId('linked-packs')).toContainText('already imported')
    await dialog.getByRole('button', { name: /^Import/ }).click()
  })

  await test.step('set it on the one item', async () => {
    const dialog = page.getByRole('dialog', { name: `Where should ${packName} apply?` })
    await expect(dialog.getByRole('checkbox', { name: packName })).toBeChecked()
    await dialog.getByRole('radio', { name: /Some items/ }).click()
    await dialog.getByRole('checkbox', { name: itemName }).click()
    await dialog.getByRole('button', { name: 'Apply' }).click()
    await expect(dialog).toBeHidden()
    await expect(
      page.getByRole('region', { name: 'Components' }).getByText('Components only')
    ).toBeVisible()
  })

  await test.step('remove it on the page of the item', async () => {
    const api = await apiAs('admin')
    await page.goto(`/portfolio/${await itemNamed(api, itemName)}`)
    await api.dispose()
    await page.getByRole('button', { name: 'Details' }).click()
    await page
      .getByRole('dialog', { name: itemName })
      .getByRole('button', { name: 'Edit' })
      .click()
    const editor = page.getByRole('dialog', { name: `Edit ${itemName}` })
    await expect(editor.getByRole('heading', { name: 'Taxonomies' })).toBeVisible()
    await editor.getByRole('button', { name: `Remove ${packName}` }).click()
    const question = page.getByRole('dialog', { name: `Remove ${packName} from ${itemName}?` })
    await expect(question).toContainText(`${packName} stops applying to ${itemName}.`)
    await expect(question).toContainText('Nothing is deleted.')
    await question.getByRole('button', { name: 'Remove' }).click()
    await expect(question).toBeHidden()
    await expect(editor.getByText(packName)).toBeHidden()
  })
})
