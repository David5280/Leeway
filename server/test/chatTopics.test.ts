// Chat's topics: naming, listing, pinning, deleting and following up into
// one, and what a question in a topic is sent with. What a quick question is
// sent with is in chatHistory.test.ts. Every call goes to a fake provider.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runAction } from '../src/actions/action.js'
import { clearChatAction, getChatAction } from '../src/actions/chat.js'
import {
  deleteChatTopicAction,
  followUpChatAction,
  updateChatTopicAction,
} from '../src/actions/chatTopics.js'
import { openTurn, type ChatEvent } from '../src/chat/turn.js'
import { isAnswering } from '../src/domain/chat/answering.js'
import { listMessages, saveExchange } from '../src/domain/chat/store.js'
import {
  createTopic,
  deleteTopic,
  followUp,
  getTopic,
  listTopics,
  ownTitle,
  topicTitle,
  updateTopic,
  type TopicChoice,
} from '../src/domain/chat/topics.js'
import type { AppError } from '../src/errors.js'
import type { FakeProvider } from './fixtures/ai.js'
import { gatewayFor, says } from './fixtures/ai.js'
import { createTestContext, resetData } from './helpers.js'

let ctx: Awaited<ReturnType<typeof createTestContext>>
let provider: FakeProvider

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  ctx.setNow(new Date('2026-12-09T18:00:00Z'))
  const gateway = gatewayFor(ctx)
  ctx.ai = gateway.ai
  provider = gateway.provider
})

const MISSING = '00000000-0000-4000-8000-000000000000'

/** Asks a question where given and waits for the whole answer, returning the last event. */
async function ask(question: string, topic: TopicChoice): Promise<ChatEvent> {
  provider.steps = [says('Fine.')]
  const events: ChatEvent[] = []
  await (await openTurn(ctx, question, () => {}, { topic })).run((event) => events.push(event))
  return events.at(-1)!
}

/** Keeps a question and answer, at a given time, in a topic or as a quick question. */
const keep = (question: string, at: string, topic: TopicChoice = 'quick') =>
  saveExchange(ctx.db, { question, answer: `${question} Yes.`, at: new Date(at), topic })

const texts = async (topicId: string | null) =>
  (await listMessages(ctx.db, topicId)).map((message) => message.text)

const refusalOf = (work: Promise<unknown>) =>
  work.then(
    () => null,
    (error: unknown) => error as AppError,
  )

describe('a topic title', () => {
  it('is the question on one line, cut at a word when long', () => {
    expect(topicTitle('  Saving   for\nthe wedding? ')).toBe('Saving for the wedding?')
    const long = topicTitle(`How much should I put toward ${'the car loan '.repeat(6)}`)
    expect(long).toBe('How much should I put toward the car loan the car loan the…')
    expect(long.length).toBeLessThanOrEqual(60)
    expect(topicTitle('x'.repeat(80))).toBe(`${'x'.repeat(59)}…`)
  })

  it('is kept as the owner typed it, refused when empty or too long', () => {
    expect(ownTitle('  Wedding   fund ')).toBe('Wedding fund')
    expect(() => ownTitle('   ')).toThrow('Give the topic a name.')
    expect(() => ownTitle('x'.repeat(61))).toThrow("Keep a topic's name to 60 characters.")
  })
})

describe('the topics', () => {
  it('lists pinned topics first, then the most recently used', async () => {
    const old = await createTopic(ctx.db, 'Old', new Date('2026-12-01T00:00:00Z'))
    const busy = await createTopic(ctx.db, 'Busy', new Date('2026-12-02T00:00:00Z'))
    const fresh = await createTopic(ctx.db, 'Fresh', new Date('2026-12-05T00:00:00Z'))
    await keep('Q?', '2026-12-08T00:00:00Z', { id: busy.id })
    await updateTopic(ctx.db, old.id, { pinned: true })

    const topics = await listTopics(ctx.db)
    expect(topics.map((topic) => [topic.title, topic.pinned])).toEqual([
      ['Old', true],
      ['Busy', false],
      ['Fresh', false],
    ])
    // Last used is its newest message, or when it was started.
    expect(topics[1]!.activeAt).toBe('2026-12-08T00:00:00.000Z')
    expect(topics[2]).toEqual(fresh)
  })

  it('renames, pins and unpins one, and refuses one that is gone', async () => {
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    expect(await updateTopic(ctx.db, topic.id, { title: ' Car loan ' })).toMatchObject({
      title: 'Car loan',
      pinned: false,
    })
    expect(await updateTopic(ctx.db, topic.id, { pinned: true })).toMatchObject({
      title: 'Car loan',
      pinned: true,
    })
    const gone = await refusalOf(updateTopic(ctx.db, MISSING, { pinned: false }))
    expect(gone?.code).toBe('not_found')
    expect((await refusalOf(getTopic(ctx.db, MISSING)))?.message).toBe('That topic not found')
  })

  it('deletes one with its messages, leaving the rest', async () => {
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    await keep('In topic?', '2026-12-09T10:00:00Z', { id: topic.id })
    await keep('Quick?', '2026-12-09T11:00:00Z')
    await deleteTopic(ctx.db, topic.id)
    expect(await listTopics(ctx.db)).toEqual([])
    expect(await texts(null)).toEqual(['Quick?', 'Quick? Yes.'])
    expect((await refusalOf(deleteTopic(ctx.db, topic.id)))?.code).toBe('not_found')
  })
})

describe('keeping an exchange', () => {
  it('starts a topic titled after the question that opens it', async () => {
    const kept = await keep('Plan the wedding fund?', '2026-12-09T10:00:00Z', 'new')
    const [topic] = await listTopics(ctx.db)
    expect(topic).toMatchObject({ title: 'Plan the wedding fund?', pinned: false })
    expect(kept!.topicId).toBe(topic!.id)
    expect(await texts(topic!.id)).toEqual([
      'Plan the wedding fund?',
      'Plan the wedding fund? Yes.',
    ])
    expect(await texts(null)).toEqual([])
  })

  it('keeps nothing in a topic deleted while it was answered', async () => {
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    await deleteTopic(ctx.db, topic.id)
    expect(await keep('Still there?', '2026-12-09T10:00:00Z', { id: topic.id })).toBeNull()
  })
})

describe('following up on a quick question', () => {
  it('moves just that question and answer into a topic titled after it', async () => {
    await keep('First?', '2026-12-09T09:00:00Z')
    const second = await keep('Can I afford a trip in March?', '2026-12-09T10:00:00Z')
    await keep('Third?', '2026-12-09T11:00:00Z')

    const topic = await runAction(ctx, followUpChatAction, { answerId: second!.answer.id })
    expect(topic).toMatchObject({
      title: 'Can I afford a trip in March?',
      activeAt: '2026-12-09T10:00:00.000Z',
    })
    expect(await texts(topic.id)).toEqual([
      'Can I afford a trip in March?',
      'Can I afford a trip in March? Yes.',
    ])
    expect(await texts(null)).toEqual(['First?', 'First? Yes.', 'Third?', 'Third? Yes.'])
  })

  it('refuses a question, an answer already in a topic, or one that is gone', async () => {
    const quick = await keep('Quick?', '2026-12-09T09:00:00Z')
    const inTopic = await keep('Topic?', '2026-12-09T10:00:00Z', 'new')
    for (const id of [quick!.question.id, inTopic!.answer.id, '999999']) {
      const refused = await refusalOf(followUp(ctx.db, id, ctx.now()))
      expect(refused?.message).toBe('That answer not found')
    }
    expect(await listTopics(ctx.db)).toHaveLength(1)
  })
})

describe('asking in a topic', () => {
  it("sends a topic's own history, however old, and never another conversation's", async () => {
    await keep('Quick one?', '2026-12-09T17:50:00Z')
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    await keep('Pay off the car?', '2026-12-01T10:00:00Z', { id: topic.id })

    await ask('And by when?', { id: topic.id })
    expect(provider.conversed[0]!.messages).toEqual([
      { role: 'user', text: 'Pay off the car?' },
      { role: 'assistant', text: 'Pay off the car? Yes.' },
      { role: 'user', text: 'And by when?' },
    ])
    await ask('What about rent?', 'quick')
    expect(provider.conversed[1]!.messages).toEqual([
      { role: 'user', text: 'Quick one?' },
      { role: 'assistant', text: 'Quick one? Yes.' },
      { role: 'user', text: 'What about rent?' },
    ])
  })

  it('starts a topic with its first question, and says which', async () => {
    const done = await ask('Plan a trip to Lisbon?', 'new')
    const [topic] = await listTopics(ctx.db)
    expect(done).toMatchObject({ type: 'done', topicId: topic!.id })
    expect(topic!.title).toBe('Plan a trip to Lisbon?')
    expect(provider.conversed[0]!.messages).toHaveLength(1)
  })

  it('refuses a deleted topic before anything is sent', async () => {
    const refused = await refusalOf(openTurn(ctx, 'Hello?', () => {}, { topic: { id: MISSING } }))
    expect(refused?.code).toBe('not_found')
    expect(isAnswering(ctx.db)).toBe(false)
    expect(provider.conversed).toHaveLength(0)
  })

  it('keeps nothing when its topic is deleted while it answers', async () => {
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    let release = () => {}
    provider.steps = [says('Fine.')]
    provider.gate = new Promise((resolve) => (release = resolve))
    const events: ChatEvent[] = []
    const turn = await openTurn(ctx, 'Hello?', () => {}, { topic: { id: topic.id } })
    const running = turn.run((event) => events.push(event))
    await runAction(ctx, deleteChatTopicAction, { id: topic.id })
    release()
    await running
    expect(events.at(-1)).toEqual({ type: 'cleared' })
    expect(await listMessages(ctx.db, topic.id)).toEqual([])
  })
})

describe('the topic actions', () => {
  it("reads a topic's conversation with every topic, and refuses one that is gone", async () => {
    await keep('Quick?', '2026-12-09T09:00:00Z')
    const kept = await keep('Topic?', '2026-12-09T10:00:00Z', 'new')
    const chat = await runAction(ctx, getChatAction, { topicId: kept!.topicId! })
    expect(chat.messages.map((message) => message.text)).toEqual(['Topic?', 'Topic? Yes.'])
    expect(chat.topics.map((topic) => topic.title)).toEqual(['Topic?'])
    const quick = await runAction(ctx, getChatAction, {})
    expect(quick.messages.map((message) => message.text)).toEqual(['Quick?', 'Quick? Yes.'])
    const gone = await refusalOf(runAction(ctx, getChatAction, { topicId: MISSING }))
    expect(gone?.code).toBe('not_found')
  })

  it('renames or pins, and refuses a change with neither', async () => {
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    const renamed = await runAction(ctx, updateChatTopicAction, { id: topic.id, title: 'Loan' })
    expect(renamed.title).toBe('Loan')
    const pinned = await runAction(ctx, updateChatTopicAction, { id: topic.id, pinned: true })
    expect(pinned.pinned).toBe(true)
    const neither = await refusalOf(runAction(ctx, updateChatTopicAction, { id: topic.id }))
    expect(neither?.code).toBe('invalid_input')
  })

  it('deletes a topic, and clearing the quick questions leaves topics', async () => {
    const first = await keep('Keep me?', '2026-12-09T09:00:00Z', 'new')
    await keep('Quick?', '2026-12-09T10:00:00Z')
    await runAction(ctx, clearChatAction, {})
    expect(await texts(null)).toEqual([])
    expect(await texts(first!.topicId)).toEqual(['Keep me?', 'Keep me? Yes.'])
    expect(await runAction(ctx, deleteChatTopicAction, { id: first!.topicId! })).toEqual({
      deleted: first!.topicId,
    })
    expect(await listTopics(ctx.db)).toEqual([])
  })
})
