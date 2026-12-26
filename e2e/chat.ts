// Helpers for Chat. The browser tests run with no Anthropic key, so Chat is
// hidden for real, and no model can ever be called. To see it on, Chat's
// actions and its stream are stood in for at the network: get_chat_status
// says it is on, get_chat and the list of conversations answer from what the
// stand-in keeps, and a question is answered with a fixed stream of
// server-sent events.

import { expect, test, type Locator, type Page } from '@playwright/test'

/** A question and its answer, long enough to wrap on every phone, linking to a screen with a picture. */
export const QUESTION = 'Can I afford a PS5 Pro right now?'
export const ANSWER = [
  'Yes. A PS5 Pro costs about $700, and you have $1,240 left before payday after the bills due by then.',
  'It would not touch the money set aside for your goals, and Groceries stays inside its budget.',
  '[Your plan](/plan) shows what every dollar is for.',
].join('\n\n')

/** What the owner told Leeway to remember, as the stand-in starts with. */
const FACTS = [
  { text: 'Saving for a wedding in June 2027' },
  { text: 'Paid twice a month, on the 15th and the last day' },
]

/** How long ago each past conversation was last used, in days, with names short and as long as can be. */
const PAST = [
  { title: 'Paying off the cards', days: 9, pinned: true },
  { title: 'Is Internationale-Lebensmittelgroßhandelsgesellschaft worth…', days: 1, pinned: false },
  { title: 'What bills are coming up?', days: 3, pinned: false },
  { title: 'Trip to Lisbon', days: 45, pinned: false },
]

/** The conversation a question asked here is in, named after the first one. */
const THIS_ONE = { id: '10000000-0000-4000-8000-000000000009', title: QUESTION, pinned: false }

const DAY_MS = 24 * 60 * 60_000

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: string
}

const event = (data: { type: string } & Record<string, unknown>) =>
  `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`

/** What an action answers with, as the server sends it. */
const result = (value: unknown) => ({ json: { result: value } })

/** Says Chat is on, so every screen has Ask Leeway's button, as with an AI key. */
export async function offerAsk(page: Page): Promise<void> {
  await page.route('**/api/actions/get_chat_status', (route) =>
    route.fulfill(result({ available: true })),
  )
}

/**
 * Turns Chat on for this page. With `conversation`, it opens with one
 * question already answered; otherwise it opens empty, with its starters.
 */
export async function pretendChatOn(page: Page, conversation = false): Promise<void> {
  const at = new Date().toISOString()
  const message = (id: number, role: Message['role'], text: string): Message => ({
    id: String(id),
    role,
    text,
    createdAt: at,
  })
  let messages: Message[] = conversation
    ? [message(1, 'user', QUESTION), message(2, 'assistant', ANSWER)]
    : []
  const now = { ...THIS_ONE, createdAt: at, activeAt: at }
  let past = PAST.map(({ title, pinned, days }, n) => {
    const used = new Date(Date.now() - days * DAY_MS).toISOString()
    const id = `10000000-0000-4000-8000-00000000000${n}`
    return { id, title, pinned, createdAt: used, activeAt: used }
  })
  let facts = FACTS.map((fact, n) => ({
    id: `00000000-0000-4000-8000-00000000000${n + 1}`,
    createdAt: at,
    ...fact,
  }))
  await offerAsk(page)
  await page.route('**/api/actions/get_chat', (route) => {
    const { conversationId } = (route.request().postDataJSON() ?? {}) as { conversationId?: string }
    const opened = past.find(({ id }) => id === conversationId)
    const kept = opened
      ? [message(90, 'user', opened.title), message(91, 'assistant', ANSWER)]
      : messages
    return route.fulfill(
      result({
        available: true,
        answering: false,
        conversation: opened ?? (messages.length > 0 ? now : null),
        messages: kept,
        changes: [],
        facts,
        allowance: { usedTokens: 12_000, limitTokens: 600_000, resetsOn: '2026-12-01' },
      }),
    )
  })
  await page.route('**/api/actions/list_chat_conversations', (route) => {
    const { search = '' } = (route.request().postDataJSON() ?? {}) as { search?: string }
    const all = messages.length > 0 ? [past[0]!, now, ...past.slice(1)] : past
    const conversations = all.filter(({ title }) =>
      title.toLowerCase().includes(search.toLowerCase()),
    )
    return route.fulfill(result({ conversations }))
  })
  await page.route('**/api/actions/delete_chat_conversation', (route) => {
    const { id } = route.request().postDataJSON() as { id: string }
    past = past.filter((conversation) => conversation.id !== id)
    return route.fulfill(result({ deleted: id }))
  })
  await page.route('**/api/actions/forget_fact', (route) => {
    const { id } = route.request().postDataJSON() as { id: string }
    facts = facts.filter((fact) => fact.id !== id)
    return route.fulfill(result({ forgotten: id }))
  })
  await page.route('**/api/chat', (route) => {
    const { message: text } = route.request().postDataJSON() as { message: string }
    const question = message(messages.length + 1, 'user', text)
    const answer = message(messages.length + 2, 'assistant', ANSWER)
    messages = [...messages, question, answer]
    return route.fulfill({
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      body: [
        event({ type: 'tool', title: 'Checking the purchase' }),
        event({ type: 'text', text: ANSWER }),
        event({ type: 'done', question, answer, conversation: now }),
      ].join(''),
    })
  })
}

/** Opens Chat, which pretendChatOn must have turned on, and waits for it. */
export async function openChat(page: Page): Promise<void> {
  await page.goto('/chat')
  await expect(page.getByRole('heading', { name: 'Ask Leeway' })).toBeVisible()
}

/** Asks the PS5 question from the starters and waits for the kept answer. */
export async function askStarter(page: Page): Promise<void> {
  await page.getByRole('button', { name: QUESTION }).click()
  await expect(page.getByRole('heading', { name: QUESTION })).toBeVisible()
  const log = page.getByRole('list', { name: 'Conversation' })
  await expect(log.getByText(/^Yes\. A PS5 Pro costs about \$700/)).toBeVisible()
}

/** Opens the list of past conversations in the box, or on a phone's full page. */
export async function openPast(within: Page | Locator): Promise<Locator> {
  await within.getByRole('button', { name: 'Past conversations' }).click()
  const list = within.getByRole('navigation', { name: 'Conversations' })
  await expect(list.getByText('Trip to Lisbon')).toBeVisible()
  return list
}

/** Keeps a picture of the screen in the test report, to look over how it is drawn. */
export async function keepPicture(page: Page, name: string): Promise<void> {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' })
}
