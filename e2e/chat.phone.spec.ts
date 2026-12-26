// Chat on a phone, upright, narrowest and turned sideways: the conversation,
// the box to type in and what Leeway remembers stay inside the screen, the
// box stays clear of the tab bar, and every control is at least 44px tall.
// Ask Leeway's button is the last item of the tab bar, or sideways floats in
// a strip the page keeps clear, and opens a box inside the screen, which a tap
// outside, or on the button again, closes with the page where it was.
// Chat is turned on by stand-ins (chat.ts); no model is called.

import { expect, test, type Page } from '@playwright/test'
import { askStarter, keepPicture, openChat, openPast, pretendChatOn } from './chat'
import { boxes, overflow, overlapping, PHONES } from './phone'
import { stillOn } from './screen'

/**
 * A spot on the page outside Ask Leeway's box where a tap does nothing but
 * close it: words or empty space, not a link, button or field.
 */
async function quietSpotOutside(page: Page): Promise<{ x: number; y: number }> {
  const spot = await page.evaluate(() => {
    const taps = 'a, button, input, select, textarea, summary, label, [tabindex], [data-ask-hold]'
    for (let y = 8; y < window.innerHeight; y += 16) {
      for (let x = 8; x < window.innerWidth; x += 16) {
        const at = document.elementFromPoint(x, y)
        if (at && !at.closest('.ask-box') && !at.closest(taps)) return { x, y }
      }
    }
    return null
  })
  expect(spot).not.toBeNull()
  return spot!
}

for (const [name, viewport] of PHONES) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true })

    test('Chat fits, with 44px targets and the box above the tab bar', async ({ page }) => {
      await pretendChatOn(page)
      await openChat(page)
      for (const starter of await boxes(page.locator('.chat-starter'))) {
        expect(starter.x + starter.width).toBeLessThanOrEqual(viewport.width)
        expect(starter.height).toBeGreaterThanOrEqual(44)
      }
      await askStarter(page)
      await page.getByText('Leeway remembers 2 things').click()
      expect(await overflow(page)).toBeLessThanOrEqual(0)

      const targets = page.locator('.chat button, .chat summary, .chat textarea')
      for (const box of await boxes(targets)) expect(box.height).toBeGreaterThanOrEqual(44)

      // Scrolled to the end, the box to type in rests above the tab bar.
      await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight }))
      const composer = (await page.locator('.chat-composer').boundingBox())!
      // Turned sideways there is no tab bar at all (the tabs are in the top row).
      const bar = page.locator('.tabbar')
      const tabbar = (await bar.count()) > 0 ? await bar.boundingBox() : null
      if (tabbar) expect(overlapping(composer, tabbar)).toBe(false)
      const lines = await boxes(page.locator('.chat-line'))
      for (const [i, a] of lines.entries()) {
        expect(a.x + a.width).toBeLessThanOrEqual(viewport.width)
        for (const b of lines.slice(i + 1)) expect(overlapping(a, b)).toBe(false)
      }
    })

    test('past conversations fit in the box, each with a full tap', async ({ page }) => {
      await pretendChatOn(page, true)
      await page.goto('/plan')
      await page.getByRole('button', { name: 'Ask Leeway' }).click()
      const box = page.getByRole('dialog', { name: 'Ask Leeway' })
      await stillOn(box)
      await keepPicture(page, `one on ${name}`)
      const list = await openPast(box)
      await stillOn(box)
      await keepPicture(page, `the list on ${name}`)
      const inside = (await box.boundingBox())!
      const targets = list.locator('.conversation-open, .chat-bar-button')
      for (const target of await boxes(targets)) {
        expect(target.height).toBeGreaterThanOrEqual(44)
        expect(target.x).toBeGreaterThanOrEqual(inside.x)
        expect(target.x + target.width).toBeLessThanOrEqual(inside.x + inside.width)
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0)
      // The longest name leaves its time and its menu on the row with it.
      const row = list.locator('.conversation', { hasText: 'Lebensmittel' })
      const [open, more] = await boxes(row.locator('button'))
      expect(Math.abs(open!.y + open!.height / 2 - (more!.y + more!.height / 2))).toBeLessThan(2)
    })

    test('Ask Leeway sits in the tab bar and opens a box inside the screen', async ({ page }) => {
      await pretendChatOn(page)
      await page.goto('/plan')
      // Every card in first, so none landing late moves the page under the test.
      await page.waitForLoadState('networkidle')
      await expect(page.locator('.spinner')).toHaveCount(0)
      // Exact, as the open box has a Close Ask Leeway of its own.
      const askButton = page.getByRole('button', { name: 'Ask Leeway', exact: true })
      const button = (await askButton.boundingBox())!
      expect(button.height).toBeGreaterThanOrEqual(44)
      expect(button.x + button.width).toBeLessThanOrEqual(viewport.width)
      // Beside the tabs, on one row with them; sideways there is no tab bar.
      const tabs = page.locator('.tabbar')
      const hasBar = (await tabs.count()) > 0
      if (hasBar) {
        const wealth = (await tabs.getByRole('link', { name: 'Wealth' }).boundingBox())!
        expect(button.x).toBeGreaterThanOrEqual(wealth.x + wealth.width)
        expect(Math.abs(button.y - wealth.y)).toBeLessThan(1)
      }
      await keepPicture(page, `the button on ${name}`)

      await page.evaluate(() => window.scrollTo({ top: 200 }))
      const scrolled = await page.evaluate(() => window.scrollY)
      await askButton.click()
      const box = page.getByRole('dialog', { name: 'Ask Leeway' })
      await expect(box.getByRole('textbox', { name: 'Your question' })).toBeFocused()
      // Measured once it has grown from the corner, not partway through.
      await stillOn(box)
      // Inside the screen, its field and close button full taps. With its field
      // focused the keyboard is up, so the tab bar steps aside for it.
      const opened = (await box.boundingBox())!
      expect(opened.x).toBeGreaterThanOrEqual(0)
      expect(opened.y).toBeGreaterThanOrEqual(0)
      expect(opened.x + opened.width).toBeLessThanOrEqual(viewport.width)
      expect(opened.y + opened.height).toBeLessThanOrEqual(viewport.height)
      if (hasBar) await expect(tabs).toBeHidden()
      const targets = box.locator('.chat-foot textarea, .chat-bar-button')
      for (const target of await boxes(targets)) expect(target.height).toBeGreaterThanOrEqual(44)

      // A tap on the page outside it shrinks it back, the page where it was.
      const outside = await quietSpotOutside(page)
      await page.mouse.click(outside.x, outside.y)
      await expect(box).toHaveCount(0)
      await expect(askButton).toBeVisible()
      await expect(page).toHaveURL(/\/plan$/)
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled)

      // In the tab bar the button stays in reach once the keyboard has closed,
      // and a tap on it closes the box rather than opening it again.
      if (!hasBar) return
      await askButton.tap()
      await expect(box.getByRole('textbox', { name: 'Your question' })).toBeFocused()
      await box.getByRole('textbox', { name: 'Your question' }).blur()
      await expect(tabs).toBeVisible()
      await stillOn(box)
      await askButton.tap()
      await expect(box).toHaveCount(0)
      await expect(askButton).toBeFocused()
    })
  })
}
