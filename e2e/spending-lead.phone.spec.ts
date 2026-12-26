// Spending's lead on every phone size, upright and sideways: the card fits the
// screen and its title is never cut. This period, past the limit, the bar's
// label stays inside the card; the last period, the sum's amounts line up on
// one right edge, each clear of its name.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { boxes, overflow, overlapping, PHONES } from './phone'
import { action } from './seed'
import { fakePastLimit, limitLead } from './spendingLimit'

/** The last period's lead, named for it: "Spent in October 2026". */
const pastLead = (page: Page) => page.getByRole('region', { name: /^Spent in / })

/** Runs `check` on `address` at every phone size. */
async function onEveryPhone(page: Page, address: string, check: (where: string) => Promise<void>) {
  await page.goto(address)
  for (const [name, viewport] of PHONES) {
    await page.setViewportSize(viewport)
    await check(`${address} on ${name}`)
  }
}

/** The card fits the screen, and its title wraps if it must but never spills out of its box. */
async function checkFit(page: Page, lead: Locator, where: string) {
  await expect(lead, where).toBeVisible()
  const card = (await lead.boundingBox())!
  expect(card.x, where).toBeGreaterThanOrEqual(0)
  expect(card.x + card.width, where).toBeLessThanOrEqual(page.viewportSize()!.width)
  expect(await overflow(page), where).toBeLessThanOrEqual(0)
  const titleCut = await lead
    .locator('.section-head h2')
    .evaluate((title) => title.scrollWidth > title.clientWidth)
  expect(titleCut, where).toBe(false)
  return card
}

test('the lead past its limit fits every phone, its label inside the card', async ({ page }) => {
  await fakePastLimit(page)
  await onEveryPhone(page, '/spending', async (where) => {
    const lead = limitLead(page)
    const card = await checkFit(page, lead, where)
    const [label] = await boxes(lead.locator('.limit-label'))
    expect(label!.x, where).toBeGreaterThanOrEqual(card.x)
    expect(label!.x + label!.width, where).toBeLessThanOrEqual(card.x + card.width)
  })
})

test('the last period’s lead fits every phone and its sum lines up', async ({ page, request }) => {
  // A long name and a large budget, so the widest figures the sum can hold are drawn.
  const { id } = await action<{ id: string }>(request, 'create_category', {
    name: 'Lead check groceries',
    budgetCents: 123_456_789,
  })
  try {
    await onEveryPhone(page, '/spending?period=-1', async (where) => {
      const lead = pastLead(page)
      await checkFit(page, lead, where)
      const sum = lead.getByRole('group', { name: 'How your budgets add up' })
      const names = await boxes(sum.locator('.playbook-row-words'))
      const amounts = await boxes(sum.locator('.num'))
      expect(amounts.length, where).toBe(3)
      const rights = new Set(amounts.map((box) => Math.round(box.x + box.width)))
      expect(rights.size, where).toBe(1)
      names.forEach((name, i) => expect(overlapping(name, amounts[i]!), where).toBe(false))
    })
  } finally {
    await action(request, 'delete_category', { id })
  }
})
