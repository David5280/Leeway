// On a phone the keyboard lifts anything fixed to the bottom of the screen up
// over the page, so while a text field has focus the tab bar steps aside, and
// it comes back once focus leaves (components/shell/useTyping.ts).

import { expect, test } from '@playwright/test'
import { IPHONE } from './phone'

test.use(IPHONE)

test('the tab bar steps aside while typing in a search field', async ({ page }) => {
  await page.goto('/spending/activity')
  const tabs = page.getByRole('navigation', { name: 'Main' })
  await expect(tabs).toBeVisible()

  // The page shows once its data is in; a field still out of sight takes no focus.
  const search = page.getByLabel('Search transactions')
  await expect(search).toBeVisible()
  await search.focus()
  await expect(tabs).toBeHidden()

  await search.blur()
  await expect(tabs).toBeVisible()
})
