// Notifications on a phone: the bell in the header opens the inbox, and the
// settings reach from there. The layout guard checks how both lay out.

import { expect, test } from '@playwright/test'
import { IPHONE } from './phone'

test.use(IPHONE)

test('the bell in the header opens the inbox, which links to its settings', async ({ page }) => {
  await page.goto('/')
  const bell = page.getByRole('banner').getByRole('link', { name: /^Inbox/ })
  const box = (await bell.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await bell.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Inbox' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings, then Notifications' }).click()
  await expect(page).toHaveURL(/\/settings\/notifications$/)
  await expect(page.getByRole('switch', { name: 'Notify me: Overdrawn' })).toBeVisible()
})

test('each switch sits at the end of its own line, beside its label', async ({ page }) => {
  await page.goto('/settings/notifications')
  const rows = page.locator('.setting').filter({ has: page.getByRole('switch') })
  await expect(rows.first()).toBeVisible()
  for (const row of await rows.all()) {
    const line = (await row.boundingBox())!
    const label = (await row.locator('.setting-label').boundingBox())!
    const knob = (await row.getByRole('switch').boundingBox())!
    // After the label, at the card's edge, and level with it.
    expect(knob.x).toBeGreaterThanOrEqual(label.x + label.width)
    expect(knob.x + knob.width).toBeCloseTo(line.x + line.width, 0)
    expect(knob.y + knob.height / 2).toBeCloseTo(line.y + line.height / 2, 0)
  }
})
