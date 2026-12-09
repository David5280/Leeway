// Topics in Chat: the quick questions by default, a new topic started by its
// first question, kept topics to move between, pin, rename and delete, and
// a quick answer followed up in a topic of its own.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chatView, liveStream, message, renderChat, type ChatView } from '../../test/chat'
import { failing, type Handlers } from '../../test/fake'
import { chatKey, sameTopic, topicField, type ChatTopic } from './topics'

afterEach(() => vi.unstubAllGlobals())

const AT = '2026-11-20T18:00:00.000Z'
const TRIP_ID = '3c2a9d4e-5b61-4f7a-8e19-0d2c4b6a8f13'
const CAR_ID = '9e7d1c2b-4a35-4b8f-a6c0-2f1e3d5b7a94'

const topic = (id: string, title: string, pinned = false): ChatTopic => ({
  id,
  title,
  pinned,
  createdAt: AT,
  activeAt: AT,
})

/**
 * A server keeping the quick questions and each topic's messages apart, as
 * get_chat reads them, with the topic actions changing what it keeps.
 */
function topicServer(kept: { topics: ChatTopic[]; quick: ChatView['messages'] }) {
  const inTopic: Record<string, ChatView['messages']> = {
    [TRIP_ID]: [message('5', 'user', 'Trip budget?'), message('6', 'assistant', 'About $900.')],
  }
  const handlers: Handlers = {
    get_chat_status: () => ({ available: true }),
    get_chat: ({ topicId }) => {
      const id = topicId as string | undefined
      if (id && !kept.topics.some((t) => t.id === id)) {
        return Response.json(
          { error: 'not_found', message: 'That topic is gone.' },
          { status: 404 },
        )
      }
      return chatView({ topics: kept.topics, messages: id ? (inTopic[id] ?? []) : kept.quick })
    },
    update_chat_topic: ({ id, title, pinned }) => {
      kept.topics = kept.topics.map((t) =>
        t.id === id
          ? { ...t, title: (title as string) ?? t.title, pinned: (pinned as boolean) ?? t.pinned }
          : t,
      )
      return kept.topics.find((t) => t.id === id)
    },
    delete_chat_topic: ({ id }) => {
      kept.topics = kept.topics.filter((t) => t.id !== id)
      return { deleted: id }
    },
    follow_up_chat: () => {
      const moved = topic(CAR_ID, 'Can I afford a car?')
      inTopic[CAR_ID] = kept.quick
      kept.topics = [moved, ...kept.topics]
      kept.quick = []
      return moved
    },
  }
  return handlers
}

const bar = () => screen.getByRole('navigation', { name: 'Conversations' })
const chip = (name: string | RegExp) => within(bar()).getByRole('button', { name })
const sent = (server: { calls: { path: string; body: unknown }[] }) =>
  server.calls.filter((call) => call.path === '/api/chat').map((call) => call.body)

describe('Chat topics', () => {
  it('opens on the quick questions, with each kept topic a tap away', async () => {
    renderChat(topicServer({ topics: [topic(TRIP_ID, 'Trip to Lisbon', true)], quick: [] }))
    await screen.findByRole('navigation', { name: 'Conversations' })
    expect(chip('Quick questions')).toHaveAttribute('aria-current', 'true')
    expect(chip('New topic')).not.toHaveAttribute('aria-current')
    expect(chip(/^Pinned: ?Trip to Lisbon$/)).toBeVisible()
  })

  it('reads a topic once opened, and sends its questions with it', async () => {
    const stream = liveStream()
    const server = renderChat(
      topicServer({ topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }),
      { '/api/chat': stream.response },
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Trip to Lisbon' }))
    expect(await screen.findByRole('heading', { name: 'Trip to Lisbon' })).toBeVisible()
    expect(screen.getByText('About $900.')).toBeVisible()
    expect(server.actions('get_chat')).toContainEqual({ topicId: TRIP_ID })
    // No Start over in a topic: Delete takes the whole topic.
    expect(screen.queryByRole('button', { name: 'Start over' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: 'Your question' }), 'And hotels?{Enter}')
    expect(sent(server)).toEqual([{ message: 'And hotels?', topic: TRIP_ID }])
  })

  it('starts a topic with its first question, then shows it open', async () => {
    const stream = liveStream()
    const kept = { topics: [] as ChatTopic[], quick: [] }
    const server = renderChat(topicServer(kept), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New topic' }))
    expect(screen.getByText('Your first question starts this topic and names it.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Can I afford a PS5 Pro right now?' }))
    expect(sent(server)).toEqual([{ message: 'Can I afford a PS5 Pro right now?', topic: 'new' }])

    kept.topics = [topic(TRIP_ID, 'Can I afford a PS5 Pro right now?')]
    stream.send({
      type: 'done',
      question: message('5', 'user', 'Can I afford a PS5 Pro right now?'),
      answer: message('6', 'assistant', 'Yes, it fits.'),
      topicId: TRIP_ID,
    })
    stream.end()
    expect(
      await screen.findByRole('heading', { name: 'Can I afford a PS5 Pro right now?' }),
    ).toBeVisible()
    expect(chip('Can I afford a PS5 Pro right now?')).toHaveAttribute('aria-current', 'true')
  })

  it('stays where the owner moved while a new topic was starting', async () => {
    const stream = liveStream()
    const kept = { topics: [] as ChatTopic[], quick: [] }
    renderChat(topicServer(kept), { '/api/chat': stream.response })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'New topic' }))
    await user.click(screen.getByRole('button', { name: 'Can I afford a PS5 Pro right now?' }))
    await user.click(chip('Quick questions'))
    kept.topics = [topic(TRIP_ID, 'Can I afford a PS5 Pro right now?')]
    stream.send({
      type: 'done',
      question: message('5', 'user', 'Can I afford a PS5 Pro right now?'),
      answer: message('6', 'assistant', 'Yes, it fits.'),
      topicId: TRIP_ID,
    })
    stream.end()
    expect(
      await screen.findByRole('button', { name: 'Can I afford a PS5 Pro right now?' }),
    ).toBeVisible()
    expect(chip('Quick questions')).toHaveAttribute('aria-current', 'true')
  })

  it('streams a question only in the conversation it was asked in', async () => {
    const stream = liveStream()
    renderChat(topicServer({ topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }), {
      '/api/chat': stream.response,
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Trip to Lisbon' }))
    await user.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'Flights?{Enter}',
    )
    expect(screen.getByText('Flights?')).toBeVisible()
    await user.click(chip('Quick questions'))
    expect(await screen.findByRole('button', { name: /PS5 Pro/ })).toBeVisible()
    expect(screen.queryByText('Flights?')).not.toBeInTheDocument()
  })

  it('hands a failed question back in the conversation it was asked in', async () => {
    const stream = liveStream()
    renderChat(topicServer({ topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }), {
      '/api/chat': stream.response,
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Trip to Lisbon' }))
    await user.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'Flights?{Enter}',
    )
    await user.click(chip('Quick questions'))
    stream.send({ type: 'error', message: 'Chat is busy right now.' })
    stream.end()
    expect(await screen.findByText('Chat is busy right now.')).toBeVisible()
    expect(chip('Trip to Lisbon')).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue('Flights?')
  })

  it('closes a topic deleted elsewhere once a question in it is refused', async () => {
    const kept = { topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }
    renderChat(topicServer(kept), {
      '/api/chat': () =>
        Response.json({ error: 'not_found', message: 'That topic not found.' }, { status: 404 }),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Trip to Lisbon' }))
    kept.topics = []
    await user.type(
      await screen.findByRole('textbox', { name: 'Your question' }),
      'Flights?{Enter}',
    )
    await waitFor(() => expect(chip('Quick questions')).toHaveAttribute('aria-current', 'true'))
    expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue('Flights?')
  })

  it('pins, renames and deletes the open topic', async () => {
    const kept = { topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }
    const server = renderChat(topicServer(kept))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Trip to Lisbon' }))

    await user.click(await screen.findByRole('button', { name: 'Pin' }))
    expect(server.actions('update_chat_topic')).toEqual([{ id: TRIP_ID, pinned: true }])
    expect(await screen.findByRole('button', { name: 'Unpin' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Rename' }))
    const name = screen.getByRole('textbox', { name: 'Topic name' })
    expect(name).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Topic name' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rename' }))
    await user.clear(screen.getByRole('textbox', { name: 'Topic name' }))
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'Topic name' }), 'Lisbon in May{Enter}')
    expect(await screen.findByRole('heading', { name: 'Lisbon in May' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText('Delete this topic?')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(server.actions('delete_chat_topic')).toEqual([{ id: TRIP_ID }])
    await waitFor(() => expect(chip('Quick questions')).toHaveAttribute('aria-current', 'true'))
    expect(within(bar()).queryByRole('button', { name: 'Lisbon in May' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveFocus()
  })

  it('goes back to the quick questions when a topic was deleted elsewhere', async () => {
    const kept = { topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick: [] }
    renderChat(topicServer(kept))
    const user = userEvent.setup()
    const trip = await screen.findByRole('button', { name: 'Trip to Lisbon' })
    kept.topics = []
    await user.click(trip)
    await waitFor(() => expect(chip('Quick questions')).toHaveAttribute('aria-current', 'true'))
  })

  it('follows up the latest quick answer in a topic of its own', async () => {
    const quick = [
      message('1', 'user', 'Can I afford a car?'),
      message('2', 'assistant', 'Not until March.'),
    ]
    const server = renderChat(topicServer({ topics: [], quick }))
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Talk more about this' }))
    expect(server.actions('follow_up_chat')).toEqual([{ answerId: '2' }])
    expect(await screen.findByRole('heading', { name: 'Can I afford a car?' })).toBeVisible()
    expect(screen.getByText('Not until March.')).toBeVisible()
    // In a topic it is already followed up.
    expect(screen.queryByRole('button', { name: 'Talk more about this' })).not.toBeInTheDocument()
  })

  it('says why a rename or a follow up was refused', async () => {
    const quick = [message('1', 'user', 'Hi'), message('2', 'assistant', 'Hello.')]
    renderChat(topicServer({ topics: [topic(TRIP_ID, 'Trip to Lisbon')], quick }), {
      '/api/actions/follow_up_chat': failing('That answer is gone.'),
      '/api/actions/update_chat_topic': failing("Keep a topic's name to 60 characters."),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Talk more about this' }))
    expect(await screen.findByText('That answer is gone.')).toBeVisible()

    await user.click(chip('Trip to Lisbon'))
    await user.click(await screen.findByRole('button', { name: 'Rename' }))
    await user.type(screen.getByRole('textbox', { name: 'Topic name' }), ' trip{Enter}')
    expect(await screen.findByText("Keep a topic's name to 60 characters.")).toBeVisible()
  })

  it('offers no follow up until there is an answer', async () => {
    renderChat(topicServer({ topics: [], quick: [message('1', 'user', 'Hello?')] }))
    expect(await screen.findByText('Hello?')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Talk more about this' })).not.toBeInTheDocument()
  })
})

describe('topic choices', () => {
  it('names the conversation for the server and the cache', () => {
    expect(topicField('quick')).toBeUndefined()
    expect(topicField('new')).toBe('new')
    expect(topicField({ id: TRIP_ID })).toBe(TRIP_ID)
    expect(chatKey(null)).toEqual(['action', 'get_chat', {}])
    expect(chatKey(TRIP_ID)).toEqual(['action', 'get_chat', { topicId: TRIP_ID }])
  })

  it('matches topics by id', () => {
    expect(sameTopic({ id: TRIP_ID }, { id: TRIP_ID })).toBe(true)
    expect(sameTopic({ id: TRIP_ID }, { id: CAR_ID })).toBe(false)
    expect(sameTopic('quick', 'quick')).toBe(true)
    expect(sameTopic('new', { id: TRIP_ID })).toBe(false)
  })
})
