import { test, expect, type Page } from '@playwright/test'

/**
 * A process node keeps the size it was created with, and the frame drawn inside
 * it grows when the label wraps. The connection handles have to sit on that
 * frame, not on the node box, or the bottom bullet ends up inside the node and
 * cannot be grabbed to start a data flow (#298).
 *
 * Driven through the guest editor because it runs with no backend. It has no
 * technology catalog of its own (the component library needs a login), so the
 * icon-backed case answers that request with a stub catalog.
 */

const GUEST_URL = '/guest'
const LONG_LABEL = 'Regional payment reconciliation worker for the nightly settlement batch'
const TECHNOLOGY = 'nginx'

async function stubFileSystemAccess(page: Page) {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).showOpenFilePicker
    delete (window as unknown as Record<string, unknown>).showSaveFilePicker
  })
}

/**
 * Let a process render its technology icon.
 *
 * The token is set after the app has mounted: a token present at load makes the
 * auth check call the API and clear it when that call fails, which is what
 * happens with no backend. Setting it afterwards is enough for the component
 * library hook to fetch, and the stub below answers that fetch.
 */
async function seedTechnologyCatalog(page: Page) {
  await page.route('**/api/component-library/**', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          slug: TECHNOLOGY,
          qualifiedSlug: null,
          name: TECHNOLOGY,
          category: 'process',
          componentType: 'backend',
          provider: TECHNOLOGY,
          iconSvg:
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#009639"/></svg>',
          sourcePack: null,
          sourcePackName: null,
          sourcePackSlug: null,
        },
      ],
    })
  )
}

async function openGuestEditor(page: Page) {
  await page.goto(GUEST_URL)
  await expect(page.locator('text=Components')).toBeVisible({ timeout: 15_000 })
}

/** Place a component from the palette, which sizes the node the way a real one is sized. */
async function place(page: Page, label: string, type: 'process' | 'datastore') {
  await page.getByText(label, { exact: true }).click()
  const node = page.locator(`.react-flow__node-${type}`).last()
  await expect(node).toBeVisible()
  return node
}

async function boxOf(locator: ReturnType<Page['locator']>) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element is not laid out')
  return box
}

async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 12 })
  await page.mouse.up()
}

async function rename(node: ReturnType<Page['locator']>, label: string) {
  await node.dblclick()
  const editor = node.locator('textarea')
  await editor.fill(label)
  await editor.press('Control+Enter')
  await expect(editor).toHaveCount(0)
}

/** The centre of a node's bottom connection bullet, in page coordinates. */
const bottomHandle = async (node: ReturnType<Page['locator']>) => {
  const box = await boxOf(node.locator('[data-handleid="bottom-source"]'))
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** Where the edge leaving a node starts, in page coordinates. */
const edgeStart = (page: Page) =>
  page.evaluate(() => {
    const path = document.querySelector<SVGPathElement>('.react-flow__edge-path')
    if (!path) return null
    const point = path.getPointAtLength(0)
    const matrix = path.getScreenCTM()
    if (!matrix) return null
    return {
      x: matrix.a * point.x + matrix.c * point.y + matrix.e,
      y: matrix.b * point.x + matrix.d * point.y + matrix.f,
    }
  })

test('a wrapped label keeps the process bottom handle and its edge on the frame', async ({
  page,
}) => {
  await stubFileSystemAccess(page)
  await seedTechnologyCatalog(page)
  await openGuestEditor(page)

  // A datastore first, moved out of the way, so the process has something to
  // connect to and the two do not land on the same spot.
  const datastore = await place(page, 'Data Store', 'datastore')
  const datastoreBox = await boxOf(datastore)
  await dragBy(page, { x: datastoreBox.x + datastoreBox.width / 2, y: datastoreBox.y + 20 }, 0, 240)

  const process = await place(page, 'Process', 'process')
  const processBox = await boxOf(process)
  await dragBy(page, { x: processBox.x + processBox.width / 2, y: processBox.y + 10 }, 0, -140)

  // An icon-backed process is the smallest box a process can have, so it is the
  // first one a long label overflows.
  await page.evaluate(() => localStorage.setItem('precogly_access_token', 'e2e-stub-token'))
  await process.click()
  await page.getByPlaceholder('e.g., Node.js, Python...').fill(TECHNOLOGY)
  await expect(process.locator('img')).toHaveCount(1)

  // An edge out of the bottom handle, to the datastore.
  const from = await bottomHandle(process)
  const target = await boxOf(datastore)
  await dragBy(page, from, target.x + target.width / 2 - from.x, target.y + 10 - from.y)
  await expect(page.locator('.react-flow__edge-path')).toHaveCount(1)

  await rename(process, LONG_LABEL)
  await process.click()

  const frame = await boxOf(process.locator('[data-node-frame]'))
  const corner = await boxOf(process.locator('.react-flow__resize-control.handle.bottom.right'))
  const handle = await bottomHandle(process)

  // The label overflows the node box: the frame is taller than the box the
  // resize corner still marks, and the bottom handle sits on the frame's edge
  // rather than up inside it.
  expect(frame.y + frame.height).toBeGreaterThan(corner.y + 10)
  expect(Math.abs(handle.y - (frame.y + frame.height))).toBeLessThan(8)

  // And the edge leaving it starts at the handle rather than a stale position.
  await page.screenshot({ path: '/downloads/shot-after.png' })
  const start = await edgeStart(page)
  expect(start).not.toBeNull()
  expect(Math.abs(start!.y - handle.y)).toBeLessThan(5)
  expect(Math.abs(start!.x - handle.x)).toBeLessThan(5)
})

test('a process used as a container still resizes from its corner', async ({ page }) => {
  await stubFileSystemAccess(page)
  await openGuestEditor(page)

  const outer = page.locator('.react-flow__node-process').nth(0)
  await place(page, 'Process', 'process')
  const placed = await boxOf(outer)
  await dragBy(page, { x: placed.x + placed.width / 2, y: placed.y + 10 }, -320, -220)

  // Room to nest into: a container keeps the size it already has, and the child
  // is placed 20x40 inside it.
  const cornerBefore = await boxOf(outer.locator('.react-flow__resize-control.handle.bottom.right'))
  await dragBy(page, { x: cornerBefore.x + 2, y: cornerBefore.y + 2 }, 110, 110)
  await expect.poll(async () => (await boxOf(outer)).width).toBeGreaterThan(placed.width + 40)

  const inner = await place(page, 'Process', 'process')
  await rename(inner, 'Child worker')
  await inner.click()
  await page.getByText('None (top-level)').click()
  await page.getByRole('option', { name: 'New Process' }).click()
  await expect(page.locator('#node-parent-process')).toContainText('New Process')

  // A container's frame fills the node, so its handles stay on the node box.
  const container = await boxOf(outer)
  const containerFrame = await boxOf(outer.locator('[data-node-frame]'))
  expect(Math.abs(containerFrame.y + containerFrame.height - (container.y + container.height))).toBeLessThan(2)
  expect(Math.abs((await bottomHandle(outer)).y - (containerFrame.y + containerFrame.height))).toBeLessThan(8)

  // And it still resizes from its corner, away from the child.
  await page.mouse.click(container.x + 6, container.y + 6)
  const corner = await boxOf(outer.locator('.react-flow__resize-control.handle.bottom.right'))
  await dragBy(page, { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }, 90, 90)
  await expect.poll(async () => (await boxOf(outer)).height).toBeGreaterThan(container.height + 15)
})
