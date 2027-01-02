import { expect, test } from '@playwright/test'

import { apiAs, createModelWithDiagram, itemNamed, ok, uniqueName } from '../../../../../e2e/helpers'

/** References to other tools, on a control and on a component. */

test('a control is linked to a GRC tool, and a second one cannot be the same', async ({ page }) => {
  const api = await apiAs('admin')
  const itemId = await itemNamed(api, 'Web app')
  const externalId = uniqueName('CTL').replaceAll(' ', '-')
  const [first, second] = [uniqueName('Backups'), uniqueName('Restore')]
  for (const name of [first, second]) {
    await ok(await api.post('/api/controls/', { data: { portfolioItem: itemId, name } }))
  }
  await api.dispose()

  const open = async (name: string) => {
    await page.goto(`/portfolio/${itemId}/verifications/controls`)
    await page.getByRole('link', { name: new RegExp(name) }).click()
    return page
      .getByRole('dialog', { name: new RegExp(name) })
      .getByRole('region', { name: 'External references' })
  }
  const add = async (values: { link?: string }) => {
    const dialog = page.getByRole('dialog', { name: 'Add external reference' })
    await dialog.getByRole('combobox', { name: 'Relation' }).click()
    await page.getByRole('option', { name: /^Same record/ }).click()
    await expect(dialog.getByRole('button', { name: 'Add' })).toBeDisabled()
    await dialog.getByRole('textbox', { name: 'Source' }).fill('grc')
    await dialog.getByRole('textbox', { name: 'ID' }).fill(externalId)
    if (values.link) await dialog.getByRole('textbox', { name: 'Link' }).fill(values.link)
    await dialog.getByRole('button', { name: 'Add' }).click()
    return dialog
  }

  await test.step('add one with a link', async () => {
    const references = await open(first)
    await references.getByRole('button', { name: 'Reference' }).click()
    await expect(await add({ link: 'https://grc.example.com/7' })).toBeHidden()
    await expect(references.getByRole('link', { name: `grc ${externalId}` })).toHaveAttribute(
      'href',
      'https://grc.example.com/7'
    )
  })

  await test.step('the second control is refused', async () => {
    const references = await open(second)
    await references.getByRole('button', { name: 'Reference' }).click()
    const dialog = await add({})
    await expect(dialog.getByRole('alert')).toContainText('already the same as')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
  })

  await test.step('remove it again', async () => {
    const references = await open(first)
    await references.getByRole('button', { name: `Remove grc ${externalId}` }).click()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(references.getByRole('listitem')).toHaveCount(0)
  })
})

test("a component's reference stays when the diagram is saved, and shows in the analysis", async ({
  page,
}) => {
  const api = await apiAs('admin')
  const { modelId, diagramId } = await createModelWithDiagram(api)
  await api.dispose()

  await page.goto(`/threat-models/${modelId}/diagrams/${diagramId}`)
  await page.locator('.react-flow__node-process', { hasText: 'Lambda' }).click()
  const references = page.getByRole('region', { name: 'External references' })
  await references.getByRole('button', { name: 'Reference' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add external reference' })
  await dialog.getByRole('textbox', { name: 'Source' }).fill('aws')
  await dialog.getByRole('textbox', { name: 'ID' }).fill('arn:aws:lambda:1')
  await dialog.getByRole('button', { name: 'Add' }).click()
  await expect(references).toContainText('aws arn:aws:lambda:1')

  await page.getByRole('textbox', { name: 'Name' }).fill('Lambda renamed')
  await page.getByRole('button', { name: 'Analyze Threats' }).click()
  const tree = page.getByTestId('analysis-tree')
  await tree.getByText('Lambda renamed', { exact: true }).click()
  await tree.getByRole('button', { name: 'Details', exact: true }).click()
  await expect(page.getByRole('region', { name: 'External references' })).toContainText(
    'aws arn:aws:lambda:1'
  )
})

test('the Overview says how many reference images there are and opens them', async ({ page }) => {
  const api = await apiAs('admin')
  const { modelId } = await createModelWithDiagram(api)
  const onePixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  )
  await ok(
    await api.post(`/api/threat-models/${modelId}/reference-images/upload/`, {
      multipart: {
        image: { name: 'whiteboard.png', mimeType: 'image/png', buffer: onePixel },
        filename: 'whiteboard.png',
        description: 'First sketch',
      },
    })
  )
  await api.dispose()

  await page.goto(`/threat-models/${modelId}`)
  await page.getByRole('button', { name: '1 reference image' }).click()
  await expect(page.getByRole('dialog')).toContainText('whiteboard.png')
})
