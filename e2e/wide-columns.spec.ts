// A tab's page on a computer: two columns of cards on a laptop, and more on a
// big screen, so the screen fills with cards rather than space, with no card
// over another (components/shell/useColumns.ts).

import { expect, test, type Page } from '@playwright/test'
import { patchSettings } from './patchSettings'

/** How many columns the page's grid has, and whether any two of its cards overlap. */
async function columnsOf(page: Page) {
  const grid = page.locator('.page-columns')
  // The heading, then at least the lead card.
  await expect(grid.locator('> *').nth(1)).toBeVisible()
  return grid.evaluate((element) => {
    const columns = getComputedStyle(element).gridTemplateColumns.split(' ').length
    const boxes = Array.from(element.children).map((child) => child.getBoundingClientRect())
    // Each pair once; a card that shows nothing has no box to overlap with.
    const overlap = boxes.some((a, i) =>
      boxes
        .slice(i + 1)
        .some(
          (b) =>
            a.height > 0 &&
            b.height > 0 &&
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1,
        ),
    )
    return { columns, overlap }
  })
}

test('the new look, with its tabs across the top, has room for one column more', async ({
  page,
}) => {
  await patchSettings(page, (settings) => ({
    ...settings,
    appearance: { ...(settings.appearance as object), theme: 'horizon' },
  }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/spending/bills')
  await expect.poll(async () => (await columnsOf(page)).columns).toBe(3)
  expect((await columnsOf(page)).overlap).toBe(false)
  // On a page not rebuilt yet, the tabs, the sections and the heading each run the whole width, one under the other.
  await page.goto('/plan/cards')
  await expect(page.locator('.page-columns > .subtabs')).toBeVisible()
  const tops = await page
    .locator('.page-columns > :is(.topbar, .subtabs)')
    .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).gridColumnEnd))
  expect(tops).toEqual(['-1', '-1'])
})

test('a laptop shows two columns of cards, and a big screen three', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/spending')
  await expect.poll(async () => (await columnsOf(page)).columns).toBe(2)
  expect((await columnsOf(page)).overlap).toBe(false)

  await page.setViewportSize({ width: 1920, height: 1080 })
  await expect.poll(async () => (await columnsOf(page)).columns).toBe(3)
  expect((await columnsOf(page)).overlap).toBe(false)
})
