import { expect, test } from '@playwright/test'

import { apiAs, itemNamed, listAll, pageAs } from '../../../../../e2e/helpers'

/** The analyst's OU owns "Web app" only: its sibling is nowhere to be seen. */

test('the analyst sees "Web app" and not "Tenant platform", also not by address', async ({ browser }) => {
  const api = await apiAs('admin')
  const tenantId = await itemNamed(api, 'Tenant platform')
  const [tenantModel] = await listAll<{ id: number }>(api, `/api/threat-models/?portfolio_item=${tenantId}`)
  await api.dispose()

  const analyst = await pageAs(browser, 'analyst')
  await analyst.goto('/')
  const table = analyst.getByRole('table')
  await expect(table.getByRole('link', { name: 'Web app', exact: true })).toBeVisible()
  await expect(table.getByRole('link', { name: 'Tenant platform' })).toHaveCount(0)
  await expect(table.getByRole('link', { name: 'Online services' })).toHaveCount(0)

  const refused = "This page doesn't exist, or you don't have access to it."
  await analyst.goto(`/portfolio/${tenantId}`)
  await expect(analyst.getByText(refused)).toBeVisible()
  await analyst.goto(`/threat-models/${tenantModel.id}/overview`)
  await expect(analyst.getByText(refused)).toBeVisible()
  await analyst.context().close()
})
