import { expect, test, type Page } from '@playwright/test'

/**
 * Settings as the Admin: add an OU and a portfolio item, invite someone
 * into the OU by email, and give the OU access to the item.
 *
 * Every row carries a timestamp, and afterEach removes what is left over.
 */

const stamp = Date.now()
const unitName = `E2E OU ${stamp}`
const itemName = `E2E item ${stamp}`
const memberEmail = `e2e-${stamp}@example.com`

const row = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text })

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

/** Over the API, so a failed step leaves nothing behind for the next run. */
async function removeLeftovers(page: Page): Promise<void> {
  await page.evaluate(
    async ({ unit, item, email }) => {
      const token = localStorage.getItem('precogly_access_token')
      const headers = { Authorization: `Bearer ${token}` }
      type Row = { id: number; name?: string; email?: string; orgUnitName?: string }
      const remove = async (endpoint: string, matches: (entry: Row) => boolean, query = '') => {
        const response = await fetch(`/api/${endpoint}/${query}`, { headers })
        const entries: Row[] = await response.json()
        for (const entry of entries.filter(matches)) {
          await fetch(`/api/${endpoint}/${entry.id}/`, { method: 'DELETE', headers })
        }
      }
      await remove('invitations', (entry) => entry.email === email)
      await remove('org-unit-access', (entry) => entry.orgUnitName === unit)
      await remove('portfolio-items', (entry) => entry.name === item, '?manage=true')
      await remove('org-units', (entry) => entry.name === unit)
    },
    { unit: unitName, item: itemName, email: memberEmail }
  )
}

test.afterEach(async ({ page }) => {
  await removeLeftovers(page)
})

test('an Admin adds an OU, an item and a member, and gives access', async ({ page }) => {
  await test.step('add an OU', async () => {
    await page.goto('/settings/org-units')
    await page.getByRole('button', { name: 'Add OU' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add OU' })
    await dialog.getByLabel('Name').fill(unitName)
    await dialog.getByRole('button', { name: 'Add OU' }).click()
    await expect(dialog).toBeHidden()
    await expect(row(page, unitName)).toBeVisible()
  })

  await test.step('link the OU to an HR system', async () => {
    await page.getByRole('button', { name: `Edit ${unitName}`, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: `Edit ${unitName}` })
    const references = dialog.getByRole('region', { name: 'External references' })
    await references.getByRole('button', { name: 'Reference' }).click()
    const newReference = page.getByRole('dialog', { name: 'Add external reference' })
    await newReference.getByRole('textbox', { name: 'Source' }).fill('hr')
    await newReference.getByRole('textbox', { name: 'ID' }).fill(`D-${stamp}`)
    await newReference.getByRole('button', { name: 'Add' }).click()
    await expect(references).toContainText(`hr D-${stamp}`)
    await dialog.getByRole('button', { name: 'Close' }).first().click()
    await expect(dialog).toBeHidden()
  })

  await test.step('an OU added from a row starts under it', async () => {
    await page.getByRole('button', { name: `Add an OU under ${unitName}` }).click()
    const dialog = page.getByRole('dialog', { name: 'Add OU' })
    await expect(dialog.getByRole('combobox', { name: 'Parent' })).toHaveText(unitName)
    await expect(dialog.getByRole('combobox', { name: 'Type' })).not.toHaveText('No type')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
  })

  await test.step('add a portfolio item', async () => {
    await page.goto('/settings/portfolio')
    await page.getByRole('button', { name: 'Add item' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add portfolio item' })
    await dialog.getByLabel('Name').fill(itemName)
    await dialog.getByRole('combobox', { name: 'Type' }).click()
    await page.getByRole('option').first().click()
    await dialog.getByRole('button', { name: 'Add item' }).click()
    await expect(dialog).toBeHidden()
    // The new item's packs and requirement sets come next; it inherits none here.
    await page.getByRole('dialog', { name: `Edit ${itemName}` }).getByRole('button', { name: 'Done' }).click()
    await expect(row(page, itemName)).toBeVisible()
  })

  await test.step('invite a member by email', async () => {
    await page.goto('/settings/people')
    await page.getByRole('button', { name: 'Add member' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add member' })
    await dialog.getByLabel('Email').fill(memberEmail)
    await choose(page, 'OU', unitName)
    await expect(dialog.getByRole('combobox', { name: 'Preset' })).toHaveText('Engineer')
    await dialog.getByRole('button', { name: 'Add member' }).click()

    const result = page.getByRole('dialog', { name: `Invited ${memberEmail}` })
    await expect(result.getByLabel('Invitation link')).toHaveValue(/\/invite\//)
    await result.getByRole('button', { name: 'Done' }).click()
    await expect(row(page, memberEmail)).toContainText('Invited')
    await expect(row(page, memberEmail)).toContainText(unitName)
  })

  await test.step('give the OU access to the item', async () => {
    await page.goto('/settings/org-unit-access')
    await page.getByRole('button', { name: `Share ${itemName}` }).click()
    const dialog = page.getByRole('dialog', { name: `Share "${itemName}"` })
    await dialog.getByLabel('Add a person or an OU').fill(unitName)
    await expect(dialog).toContainText(`The members of ${unitName} get their own levels`)
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(dialog.getByText(`${unitName} (OU)`)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(row(page, itemName)).toContainText(unitName)
  })

  await test.step('take it all away again', async () => {
    await page.getByRole('button', { name: `Remove ${unitName} from ${itemName}` }).click()
    await expect(row(page, itemName)).not.toContainText(unitName)

    await page.goto('/settings/people')
    await row(page, memberEmail).getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Cancel invitation' }).click()
    await expect(row(page, memberEmail)).toHaveCount(0)

    for (const [url, name] of [
      ['/settings/portfolio', itemName],
      ['/settings/org-units', unitName],
    ]) {
      await page.goto(url)
      await page.getByRole('button', { name: `Delete ${name}` }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('textbox').fill(name)
      await dialog.getByRole('button', { name: 'Delete' }).click()
      await expect(row(page, name)).toHaveCount(0)
    }
  })
})
