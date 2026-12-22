// Chat on a desktop. With no Anthropic key, as the test server runs, Chat is
// hidden for real: no Ask Leeway button or box, and its address leads home.
// Turned on by stand-ins (chat.ts), Ask Leeway's logo button opens a box in
// the corner of any screen, which answers a starter as a stream, remembers,
// forgets and finds past conversations, and the full Chat page keeps the list
// of them open beside the conversation.

import { expect, test } from '@playwright/test'
import {
  ANSWER,
  askStarter,
  keepPicture,
  openChat,
  openPast,
  pretendChatOn,
  QUESTION,
} from './chat'
import { stillOn } from './screen'

test('is hidden entirely without an AI key', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('link', { name: 'Chat' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Ask Leeway/ })).toHaveCount(0)

  await page.goto('/chat')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Ask Leeway' })).toHaveCount(0)
})

test('with a key, it opens in the corner of any screen and answers a starter', async ({ page }) => {
  await pretendChatOn(page)
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Ask Leeway' }).click()
  const box = page.getByRole('dialog', { name: 'Ask Leeway' })
  await expect(box.getByRole('heading', { name: 'Ask anything about your money' })).toBeVisible()
  await expect(box.getByRole('textbox', { name: 'Your question' })).toHaveAttribute(
    'placeholder',
    'Ask about Your plan',
  )
  await expect(page).toHaveURL(/\/plan$/)
  // About 400px wide, anchored to the bottom right, inside the window, once
  // it has swung open: mid-turn its bounding box is wider than at rest.
  await stillOn(box)
  const opened = (await box.boundingBox())!
  const screenSize = page.viewportSize()!
  expect(opened.width).toBeLessThanOrEqual(400)
  expect(opened.x + opened.width).toBeLessThanOrEqual(screenSize.width)
  expect(opened.y + opened.height).toBeLessThanOrEqual(screenSize.height)

  await askStarter(page)
  const log = page.getByRole('list', { name: 'Conversation' })
  await expect(log.getByText('Can I afford a PS5 Pro right now?')).toBeVisible()

  // What it remembers can be read and forgotten.
  await page.getByText('Leeway remembers 2 things').click()
  await page.getByRole('button', { name: 'Forget: Saving for a wedding in June 2027' }).click()
  await expect(page.getByText('Leeway remembers 1 thing')).toBeVisible()

  // It is in the list already, and a new one brings the starters back.
  const list = await openPast(box)
  await expect(
    list.getByRole('button', { name: new RegExp(`^${QUESTION.slice(0, -1)}`) }),
  ).toBeVisible()
  await box.getByRole('button', { name: 'New conversation' }).click()
  await expect(box.getByRole('button', { name: QUESTION })).toBeVisible()
})

test('past conversations are found, opened and deleted in the box', async ({ page }) => {
  await pretendChatOn(page)
  await page.goto('/plan')
  await page.getByRole('button', { name: 'Ask Leeway' }).click()
  const box = page.getByRole('dialog', { name: 'Ask Leeway' })
  const list = await openPast(box)
  await expect(list.getByRole('heading', { level: 3 }).first()).toHaveText('Pinned')
  await keepPicture(page, 'conversations-box')

  await list.getByRole('searchbox', { name: 'Search conversations' }).fill('lisbon')
  await expect(list.getByText('What bills are coming up?')).toHaveCount(0)
  await list.getByRole('button', { name: /^Trip to Lisbon/ }).click()
  await expect(box.getByRole('heading', { name: 'Trip to Lisbon' })).toBeVisible()
  await expect(box.getByText(ANSWER.slice(0, 40))).toBeVisible()

  const again = await openPast(box)
  await again.getByRole('button', { name: 'More for Trip to Lisbon' }).click()
  // The menu opens inside the window, over the box, and takes the press.
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await again.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(again.getByText('Trip to Lisbon')).toHaveCount(0)
  await expect(again.getByText('What bills are coming up?')).toBeVisible()
})

test('the full page keeps the list open beside the conversation', async ({ page }) => {
  await pretendChatOn(page, true)
  await openChat(page)
  const list = page.getByRole('navigation', { name: 'Conversations' })
  await expect(list.getByText('Trip to Lisbon')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Past conversations' })).toHaveCount(0)
  const beside = (await list.boundingBox())!
  const said = (await page.getByRole('list', { name: 'Conversation' }).boundingBox())!
  expect(beside.x + beside.width).toBeLessThanOrEqual(said.x)
  await keepPicture(page, 'conversations-page')
  await list.getByRole('button', { name: /^Trip to Lisbon/ }).click()
  await expect(page.getByRole('heading', { name: 'Trip to Lisbon' })).toBeVisible()
})

test('a typed question goes with Enter', async ({ page }) => {
  await pretendChatOn(page)
  await openChat(page)
  const asked = page.waitForRequest('**/api/chat')
  await page.getByRole('textbox', { name: 'Your question' }).fill('What bills are due this week?')
  await page.keyboard.press('Enter')
  expect((await asked).postDataJSON()).toEqual({ message: 'What bills are due this week?' })
  await expect(page.getByRole('heading', { name: QUESTION })).toBeVisible()
})

test('it closes on Escape and carries the screen it was opened on', async ({ page }) => {
  await pretendChatOn(page)
  await page.goto('/plan')
  const button = page.getByRole('button', { name: 'Ask Leeway' })
  await button.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Ask Leeway' })).toHaveCount(0)
  await expect(button).toBeFocused()

  await page.getByRole('link', { name: 'Wealth', exact: true }).click()
  await page.getByRole('button', { name: 'Ask Leeway' }).click()
  const box = page
    .getByRole('dialog', { name: 'Ask Leeway' })
    .getByRole('textbox', { name: 'Your question' })
  await expect(box).toHaveAttribute('placeholder', 'Ask about Net worth')
  const asked = page.waitForRequest('**/api/chat')
  await box.fill('Am I on track?')
  await page.keyboard.press('Enter')
  expect((await asked).postDataJSON()).toEqual({
    message: 'Am I on track?',
    context: { screen: 'Net worth' },
  })
})
