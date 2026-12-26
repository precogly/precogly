import { expect, test } from '@playwright/test'

import { apiAs, createModelWithDiagram, pageAs } from '../../../../../e2e/helpers'

/** GRC reads threat models: the diagram opens, and nothing on it can be changed. */

test('GRC opens a diagram read-only', async ({ browser }) => {
  const api = await apiAs('admin')
  const { modelId, diagramId } = await createModelWithDiagram(api)
  await api.dispose()

  const grc = await pageAs(browser, 'grc')
  await grc.goto(`/threat-models/${modelId}/diagrams/${diagramId}`)
  const node = grc.locator('.react-flow__node-process', { hasText: 'Lambda' })
  await expect(node).toBeVisible()
  await expect(grc.getByText('Read only')).toBeVisible()
  for (const name of ['Save', 'Delete', 'Templates', 'Generate', 'Undo']) {
    await expect(grc.getByRole('button', { name, exact: true })).toHaveCount(0)
  }
  await expect(grc.getByRole('textbox', { name: 'Search components...' })).toHaveCount(0)

  // A node can be read, not renamed, deleted or given a threat.
  await node.click()
  const panel = grc.getByRole('complementary')
  await expect(panel.getByRole('heading', { name: 'Lambda' })).toBeVisible()
  await expect(panel.getByRole('textbox')).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Threat', exact: true })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Delete Node' })).toHaveCount(0)

  // Nor can it be dragged.
  const before = await node.boundingBox()
  await node.hover()
  await grc.mouse.down()
  await grc.mouse.move(before!.x + 200, before!.y + 120, { steps: 8 })
  await grc.mouse.up()
  const after = await node.boundingBox()
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(5)
  await grc.context().close()
})
