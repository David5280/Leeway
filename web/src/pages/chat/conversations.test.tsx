// Ask Leeway's conversations: the one going on opens by itself, each new one
// starts with its first question, and past ones are listed by day to find,
// open, pin, rename and delete. The list takes the conversation's place, or
// stays beside it on a computer's full page.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chatView,
  conversation,
  liveStream,
  message,
  renderChat,
  type ChatView,
  type Conversation,
} from '../../test/chat'
import { failing, type Handlers } from '../../test/fake'
import { COMPUTER, windowOf } from '../../test/frames'
import { byDay, lastUsed, type Clock } from './conversations'

const TRIP = conversation('3c2a9d4e-5b61-4f7a-8e19-0d2c4b6a8f13', 'Trip to Lisbon')
const CAR = conversation('9e7d1c2b-4a35-4b8f-a6c0-2f1e3d5b7a94', 'Can I afford a car?')

/** What the fake server keeps: the conversations, latest first, and which is still going on. */
interface Kept {
  conversations: Conversation[]
  current: string | null
}

const SAID: Record<string, ChatView['messages']> = {
  [TRIP.id]: [message('5', 'user', 'Trip budget?'), message('6', 'assistant', 'About $900.')],
  [CAR.id]: [message('7', 'user', CAR.title), message('8', 'assistant', 'Not until March.')],
}

/** A server that answers the conversation actions from what it keeps, as the real one does. */
function conversationServer(kept: Kept): Handlers {
  const change = (id: unknown, fields: Partial<Conversation>) => {
    kept.conversations = kept.conversations.map((c) => (c.id === id ? { ...c, ...fields } : c))
    return kept.conversations.find((c) => c.id === id)
  }
  return {
    get_chat_status: () => ({ available: true }),
    get_chat: ({ conversationId }) => {
      const id = conversationId ?? kept.current
      if (!id) return chatView()
      const found = kept.conversations.find((c) => c.id === id)
      if (!found) {
        return Response.json({ error: 'not_found', message: 'That is gone.' }, { status: 404 })
      }
      return chatView({ conversation: found, messages: SAID[found.id] ?? [] })
    },
    list_chat_conversations: ({ search }) => ({
      conversations: kept.conversations.filter(
        ({ title }) => !search || title.toLowerCase().includes(String(search).toLowerCase()),
      ),
    }),
    update_chat_conversation: ({ id, ...fields }) => change(id, fields),
    delete_chat_conversation: ({ id }) => {
      kept.conversations = kept.conversations.filter((c) => c.id !== id)
      if (kept.current === id) kept.current = null
      return { deleted: id }
    },
  }
}

const both = (): Kept => ({ conversations: [CAR, TRIP], current: CAR.id })
const sent = (server: { calls: { path: string; body: unknown }[] }) =>
  server.calls.filter((call) => call.path === '/api/chat').map((call) => call.body)
const field = () => screen.findByRole('textbox', { name: 'Your question' })
const title = (name: string) => screen.findByRole('heading', { level: 2, name })
const list = () => screen.findByRole('navigation', { name: 'Conversations' })
const row = async (name: string) =>
  within(await list()).findByRole('button', { name: new RegExp(`^${name.replace('?', '\\?')}`) })

/** Opens a conversation's menu in the list and picks from it. */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, choice: string) {
  await user.click(within(await list()).getByRole('button', { name: `More for ${name}` }))
  await user.click(screen.getByRole('menuitem', { name: choice }))
}

afterEach(() => vi.unstubAllGlobals())

describe('on a phone', () => {
  beforeEach(() => void windowOf({ width: 390, height: 844 }))

  it('opens the conversation still going on, and goes on with it', async () => {
    const stream = liveStream()
    const server = renderChat(conversationServer(both()), { '/api/chat': stream.response })
    const user = userEvent.setup()
    expect(await title(CAR.title)).toBeVisible()
    expect(screen.getByText('Not until March.')).toBeVisible()
    await user.type(await field(), 'And a used one?{Enter}')
    expect(sent(server)).toEqual([{ message: 'And a used one?', conversationId: CAR.id }])
  })

  it('opens a new one when none is going on, with no call to save it', async () => {
    renderChat(conversationServer({ ...both(), current: null }))
    expect(await title('New conversation')).toBeVisible()
    expect(screen.getByRole('button', { name: /PS5 Pro/ })).toBeVisible()
    expect(screen.queryByText('Not until March.')).not.toBeInTheDocument()
  })

  it('keeps the one on screen open once its time is up', async () => {
    const kept = both()
    const server = renderChat({
      ...conversationServer(kept),
      forget_fact: () => ({ forgotten: '1' }),
      get_chat: (input) => ({
        ...(conversationServer(kept).get_chat!(input) as ChatView),
        facts: [{ id: '1', text: 'Paid weekly', createdAt: CAR.createdAt }],
      }),
    })
    const user = userEvent.setup()
    await title(CAR.title)
    kept.current = null
    // Any change reads everything again.
    await user.click(screen.getByText('Leeway remembers 1 thing'))
    await user.click(screen.getByRole('button', { name: 'Forget: Paid weekly' }))
    await waitFor(() => expect(server.actions('get_chat').length).toBeGreaterThan(1))
    expect(await title(CAR.title)).toBeVisible()
    expect(screen.getByText('Not until March.')).toBeVisible()
  })

  it('starts a new one with its first question, and names it', async () => {
    const stream = liveStream()
    const kept = both()
    const server = renderChat(conversationServer(kept), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await title(CAR.title)
    await user.click(screen.getByRole('button', { name: 'New conversation' }))
    expect(await title('New conversation')).toBeVisible()
    await waitFor(async () => expect(await field()).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'What bills are coming up?' }))
    expect(sent(server)).toEqual([{ message: 'What bills are coming up?' }])

    const bills = conversation('5d3b1a7c-8e2f-4c6d-b9a0-7f1e3c5d2b48', 'What bills are coming up?')
    kept.conversations = [bills, ...kept.conversations]
    SAID[bills.id] = [message('9', 'user', bills.title), message('10', 'assistant', 'Rent.')]
    const [question, answer] = SAID[bills.id]!
    stream.send({ type: 'done', question: question!, answer: answer!, conversation: bills })
    stream.end()
    expect(await title(bills.title)).toBeVisible()
    const log = screen.getByRole('list', { name: 'Conversation' })
    expect(within(log).getByText('Rent.')).toBeVisible()
    // The field stayed the same one all along, so typing can go on.
    await user.type(await field(), 'Next month?{Enter}')
    expect(sent(server).at(-1)).toEqual({ message: 'Next month?', conversationId: bills.id })
  })

  it('swaps the conversation for the list and back, and opens one from it', async () => {
    renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await title(CAR.title)
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    expect(await title('Conversations')).toBeVisible()
    expect(screen.queryByText('Not until March.')).not.toBeInTheDocument()
    expect(await row(CAR.title)).toHaveAttribute('aria-current', 'true')
    expect(await row(TRIP.title)).not.toHaveAttribute('aria-current')

    await user.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(screen.getByText('Not until March.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    await user.click(await row(TRIP.title))
    expect(await title(TRIP.title)).toBeVisible()
    expect(await screen.findByText('About $900.')).toBeVisible()
    // Focus stays by the list's button, not the top of the page.
    expect(screen.getByRole('button', { name: 'Past conversations' })).toHaveFocus()
  })

  it('leaves the list for a new conversation, ready to type in', async () => {
    renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await title(CAR.title)
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    await user.click(screen.getByRole('button', { name: 'New conversation' }))
    await waitFor(async () => expect(await field()).toHaveFocus())
    expect(screen.queryByRole('navigation', { name: 'Conversations' })).not.toBeInTheDocument()
  })

  it('finds conversations, says when none match, and shows all again', async () => {
    const server = renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    const search = await screen.findByRole('searchbox', { name: 'Search conversations' })
    await user.type(search, ' lisbon ')
    await waitFor(async () =>
      expect(within(await list()).queryByText(CAR.title)).not.toBeInTheDocument(),
    )
    expect(await row(TRIP.title)).toBeVisible()
    expect(server.actions('list_chat_conversations')).toContainEqual({ search: 'lisbon' })
    await user.clear(search)
    await user.type(search, 'boat')
    expect(await screen.findByText('Nothing found for "boat".')).toBeVisible()
    await user.clear(search)
    expect(await row(CAR.title)).toBeVisible()
  })

  it('says where conversations will be while there are none', async () => {
    renderChat(conversationServer({ conversations: [], current: null }))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    expect(await screen.findByText('Your conversations are kept here.')).toBeVisible()
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
  })

  it('says why the list could not be read', async () => {
    renderChat(conversationServer(both()), {
      '/api/actions/list_chat_conversations': failing('The database is away.'),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    expect(await screen.findByText('The database is away.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Back to the conversation' })).toBeVisible()
  })

  it('pins and unpins one', async () => {
    const server = renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    await row(TRIP.title)
    await pick(user, TRIP.title, 'Pin')
    const pinned = await screen.findByRole('region', { name: 'Pinned' })
    expect(within(pinned).getByText(TRIP.title)).toBeVisible()
    await pick(user, TRIP.title, 'Unpin')
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Pinned' })).not.toBeInTheDocument(),
    )
    expect(server.actions('update_chat_conversation')).toEqual([
      { id: TRIP.id, pinned: true },
      { id: TRIP.id, pinned: false },
    ])
  })

  it('renames one in place, unless left with Escape or no name', async () => {
    const server = renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    await row(TRIP.title)
    await pick(user, TRIP.title, 'Rename')
    expect(screen.getByRole('textbox', { name: 'Conversation name' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(await row(TRIP.title)).toHaveFocus()

    await pick(user, TRIP.title, 'Rename')
    const name = screen.getByRole('textbox', { name: 'Conversation name' })
    await user.clear(name)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(name, 'Lisbon in May{Enter}')
    await waitFor(async () => expect(await row('Lisbon in May')).toHaveFocus())
    expect(server.actions('update_chat_conversation')).toEqual([
      { id: TRIP.id, title: 'Lisbon in May' },
    ])
  })

  it('deletes one only once asked twice, and never the one on screen by mistake', async () => {
    const server = renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    await row(TRIP.title)
    await pick(user, TRIP.title, 'Delete')
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Keep' }))
    expect(await row(TRIP.title)).toHaveFocus()
    expect(server.actions('delete_chat_conversation')).toHaveLength(0)

    await pick(user, TRIP.title, 'Delete')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText(TRIP.title)).not.toBeInTheDocument())
    expect(server.actions('delete_chat_conversation')).toEqual([{ id: TRIP.id }])
    await waitFor(async () => expect(await list()).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(await title(CAR.title)).toBeVisible()
  })

  it('leaves a new conversation where the open one was deleted', async () => {
    renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await title(CAR.title)
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    await row(CAR.title)
    await pick(user, CAR.title, 'Delete')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText(CAR.title)).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(await title('New conversation')).toBeVisible()
  })

  it('says why a pin, a rename or a delete was refused', async () => {
    renderChat(conversationServer(both()), {
      '/api/actions/update_chat_conversation': failing('The name is too long.'),
      '/api/actions/delete_chat_conversation': failing('That conversation is busy.'),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Past conversations' }))
    await row(TRIP.title)
    await pick(user, TRIP.title, 'Pin')
    expect(await screen.findByRole('alert')).toHaveTextContent('The name is too long.')
    await pick(user, TRIP.title, 'Rename')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('The name is too long.')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await pick(user, TRIP.title, 'Delete')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('That conversation is busy.')
  })
})

describe('a question in one conversation', () => {
  beforeEach(() => void windowOf({ width: 390, height: 844 }))

  /** Opens another conversation from the list. */
  async function open(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    await user.click(await row(name))
  }

  it('streams only there', async () => {
    const stream = liveStream()
    renderChat(conversationServer(both()), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await title(CAR.title)
    await user.type(await field(), 'A van?{Enter}')
    expect(await screen.findByText('A van?')).toBeVisible()
    await open(user, TRIP.title)
    expect(await screen.findByText('About $900.')).toBeVisible()
    expect(screen.queryByText('A van?')).not.toBeInTheDocument()
    await open(user, CAR.title)
    expect(await screen.findByText('A van?')).toBeVisible()
  })

  it('that starts it leaves the owner where they moved meanwhile', async () => {
    const stream = liveStream()
    const kept = both()
    renderChat(conversationServer(kept), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await title(CAR.title)
    await user.click(screen.getByRole('button', { name: 'New conversation' }))
    await user.click(await screen.findByRole('button', { name: 'How am I doing this month?' }))
    await open(user, TRIP.title)
    const month = conversation('7a5c3e1d-2b4f-4d6e-8c0a-9f7b5d3e1c26', 'How am I doing this month?')
    kept.conversations = [month, ...kept.conversations]
    stream.send({
      type: 'done',
      question: message('9', 'user', month.title),
      answer: message('10', 'assistant', 'Fine.'),
      conversation: month,
    })
    stream.end()
    await user.click(screen.getByRole('button', { name: 'Past conversations' }))
    expect(await row(month.title)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back to the conversation' }))
    expect(await title(TRIP.title)).toBeVisible()
  })

  it('comes back to it, with its words, when it fails', async () => {
    const stream = liveStream()
    renderChat(conversationServer(both()), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await title(CAR.title)
    await user.type(await field(), 'A van?{Enter}')
    await open(user, TRIP.title)
    stream.send({ type: 'error', message: 'Chat is busy right now.' })
    stream.end()
    expect(await screen.findByText('Chat is busy right now.')).toBeVisible()
    expect(await title(CAR.title)).toBeVisible()
    expect(await field()).toHaveValue('A van?')
  })

  it('closes it for a new one when it was deleted elsewhere', async () => {
    const kept = both()
    renderChat(conversationServer(kept), {
      '/api/chat': () =>
        Response.json({ error: 'not_found', message: 'That is gone.' }, { status: 404 }),
    })
    const user = userEvent.setup()
    await title(CAR.title)
    kept.conversations = [TRIP]
    await user.type(await field(), 'A van?{Enter}')
    expect(await title('New conversation')).toBeVisible()
    expect(await field()).toHaveValue('A van?')
  })
})

describe('on a computer', () => {
  beforeEach(() => void windowOf(COMPUTER))

  it('keeps the list open beside the conversation', async () => {
    renderChat(conversationServer(both()))
    const user = userEvent.setup()
    await title(CAR.title)
    expect(screen.queryByRole('button', { name: 'Past conversations' })).not.toBeInTheDocument()
    const trip = await row(TRIP.title)
    await user.click(trip)
    expect(await title(TRIP.title)).toBeVisible()
    expect(await screen.findByText('About $900.')).toBeVisible()
    expect(trip).toHaveAttribute('aria-current', 'true')
    expect(trip).toHaveFocus()
  })
})

describe('the list by day', () => {
  // Wednesday evening in Denver, already Thursday in UTC.
  const clock: Clock = {
    timeZone: 'America/Denver',
    locale: 'en-US',
    now: new Date('2026-12-24T03:00:00Z'),
  }
  const used = (activeAt: string, pinned = false) =>
    conversation(activeAt, activeAt, { activeAt, pinned })

  it('puts each under its day, on the calendar where the owner is', () => {
    const conversations = [
      used('2025-01-05T18:00:00Z', true),
      used('2026-12-24T02:00:00Z'),
      used('2026-12-23T07:30:00Z'),
      used('2026-12-23T06:30:00Z'),
      used('2026-12-21T18:00:00Z'),
      used('2026-12-17T18:00:00Z'),
      used('2026-12-16T18:00:00Z'),
      used('2026-11-30T18:00:00Z'),
      used('2026-11-02T18:00:00Z'),
      used('2025-11-02T18:00:00Z'),
    ]
    const groups = byDay(conversations, clock)
    expect(groups.map(({ label, conversations: { length } }) => [label, length])).toEqual([
      ['Pinned', 1],
      ['Today', 2],
      ['Yesterday', 1],
      ['This week', 2],
      ['December', 1],
      ['November', 2],
      ['November 2025', 1],
    ])
    expect(byDay([], clock)).toEqual([])
  })

  it.each([
    ['2026-12-24T02:00:00Z', false, '7:00 PM'],
    ['2026-12-23T06:30:00Z', false, '11:30 PM'],
    // Under Pinned no heading says which day it was.
    ['2026-12-23T06:30:00Z', true, 'Tue'],
    ['2026-12-21T18:00:00Z', false, 'Mon'],
    ['2026-12-16T18:00:00Z', false, 'Dec 16'],
    ['2025-11-02T18:00:00Z', false, 'Nov 2, 2025'],
  ])('says when %s (pinned: %s) was as shortly as is clear', (at, pinned, words) => {
    expect(lastUsed(used(at, pinned), clock)).toBe(words)
  })
})
