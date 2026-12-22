// Which past messages go with a question in Chat: a topic's latest, or a
// quick question's own sitting, small enough to send with every call. And
// what the model gets with a follow-up: the words it follows, with figures
// read again. Every call goes to a fake provider.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runAction } from '../src/actions/action.js'
import { clearChatAction } from '../src/actions/chat.js'
import { historyFor, QUICK_HISTORY, SITTING_BREAK_MS, TOPIC_HISTORY } from '../src/chat/history.js'
import { CHAT_SYSTEM } from '../src/chat/prompt.js'
import { openTurn, type ChatEvent } from '../src/chat/turn.js'
import { listMessages, type ChatMessage } from '../src/domain/chat/store.js'
import { createTopic, type TopicChoice } from '../src/domain/chat/topics.js'
import { actionCaller } from './actionCaller.js'
import { gatewayFor, says, type FakeProvider } from './fixtures/ai.js'
import { seedFinances } from './fixtures/finances.js'
import { createTestContext, resetData } from './helpers.js'

const NOW = new Date('2026-11-17T18:00:00Z')
const MINUTE = 60_000
const TOPIC: TopicChoice = { id: 'topic' }

/** A question and its answer, kept together the given minutes before NOW. */
function exchange(question: string, minutesAgo: number, answer = `${question} Yes.`) {
  const createdAt = new Date(NOW.getTime() - minutesAgo * MINUTE).toISOString()
  const kept = (role: ChatMessage['role'], text: string) => ({ id: '1', role, text, createdAt })
  return [kept('user', question), kept('assistant', answer)]
}

/** The words of the past messages sent with a question asked at NOW. */
const sent = (past: ChatMessage[], topic: TopicChoice) =>
  historyFor(past, topic, NOW).map((message) => ('text' in message ? message.text : null))

describe("a quick question's history", () => {
  it('is what was asked just before, in order, as said', () => {
    expect(historyFor(exchange('Rent?', 2), 'quick', NOW)).toEqual([
      { role: 'user', text: 'Rent?' },
      { role: 'assistant', text: 'Rent? Yes.' },
    ])
    expect(historyFor([], 'quick', NOW)).toEqual([])
  })

  it('starts fresh once the break since the last message is long enough', () => {
    const breakMinutes = SITTING_BREAK_MS / MINUTE
    expect(sent(exchange('Rent?', breakMinutes - 1), 'quick')).toEqual(['Rent?', 'Rent? Yes.'])
    expect(sent(exchange('Rent?', breakMinutes), 'quick')).toEqual([])
  })

  it('measures the break between messages, so a long sitting stays one', () => {
    const past = [
      ...exchange('Yesterday?', 60 * 24),
      ...exchange('First?', 50),
      ...exchange('Second?', 25),
    ]
    // The first is 50 minutes old, but only 25 before the second.
    expect(sent(past, 'quick')).toEqual(['First?', 'First? Yes.', 'Second?', 'Second? Yes.'])
  })

  it('keeps to the last three questions', () => {
    const past = ['One?', 'Two?', 'Three?', 'Four?'].flatMap((question) => exchange(question, 1))
    expect(QUICK_HISTORY.messages).toBe(6)
    expect(sent(past, 'quick')).toEqual(
      ['Two?', 'Three?', 'Four?'].flatMap((question) => [question, `${question} Yes.`]),
    )
  })

  it('leaves out what is too long to send, never opening with an answer', () => {
    // This answer fits on its own, but its question does not fit with it.
    const long = 'x'.repeat(QUICK_HISTORY.chars - 'Rent?Rent? Yes.'.length)
    const past = [...exchange('Old?', 2, long), ...exchange('Rent?', 1)]
    expect(sent(past, 'quick')).toEqual(['Rent?', 'Rent? Yes.'])
  })
})

describe("a topic's history", () => {
  it('goes with its question however long ago it was', () => {
    expect(sent(exchange('Pay off the car?', 60 * 24 * 90), TOPIC)).toEqual([
      'Pay off the car?',
      'Pay off the car? Yes.',
    ])
  })

  it('is its latest messages that fit, starting with a question', () => {
    const many = Array.from({ length: 12 }, (_, index) => exchange(`Q${index}?`, 1)).flat()
    expect(sent(many, TOPIC)).toHaveLength(TOPIC_HISTORY.messages)
    const long = 'x'.repeat(TOPIC_HISTORY.chars - 'Rent?Rent? Yes.'.length)
    expect(sent([...exchange('Old?', 2, long), ...exchange('Rent?', 1)], TOPIC)).toEqual([
      'Rent?',
      'Rent? Yes.',
    ])
  })
})

describe('following up on a quick question', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  let provider: FakeProvider
  const caller = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(NOW)
    const gateway = gatewayFor(ctx)
    ctx.ai = gateway.ai
    provider = gateway.provider
  })

  /** Asks a question, answered with the given words, and waits for the end. */
  async function ask(question: string, answer = 'Fine.', topic: TopicChoice = 'quick') {
    provider.steps = [says(answer)]
    const events: ChatEvent[] = []
    const turn = await openTurn(ctx, question, () => {}, { topic })
    await turn.run((event) => events.push(event))
    return events.at(-1)!
  }
  const later = (minutes: number) => ctx.setNow(new Date(ctx.now().getTime() + minutes * MINUTE))
  const lastSent = () => provider.conversed.at(-1)!

  it('sends the question it follows, and its answer', async () => {
    await ask('Can I afford a $600 bike?', 'Yes, from savings.')
    later(2)
    expect(await ask('What about next month?')).toMatchObject({ type: 'done', topicId: null })
    expect(lastSent().messages).toEqual([
      { role: 'user', text: 'Can I afford a $600 bike?' },
      { role: 'assistant', text: 'Yes, from savings.' },
      { role: 'user', text: 'What about next month?' },
    ])
  })

  it('starts fresh after a break, while the earlier ones stay to look back on', async () => {
    await ask('Can I afford a $600 bike?')
    later(SITTING_BREAK_MS / MINUTE)
    await ask('How am I doing?')
    expect(lastSent().messages).toEqual([{ role: 'user', text: 'How am I doing?' }])
    expect(await listMessages(ctx.db)).toHaveLength(4)
  })

  it('starts fresh once the owner starts over, and in a topic', async () => {
    await ask('Can I afford a $600 bike?')
    const topic = await createTopic(ctx.db, 'Car', ctx.now())
    await ask('Pay off the car?', 'Yes.', { id: topic.id })
    expect(lastSent().messages).toHaveLength(1)
    await runAction(ctx, clearChatAction, {})
    await ask('How am I doing?')
    expect(lastSent().messages).toHaveLength(1)
  })

  it('sends figures read again, and says earlier ones may be out of date', async () => {
    await seedFinances(ctx, caller)
    await ask('What is in checking?', 'You have $3,250 in checking.')
    expect(lastSent().context).toContain('Checking $3,250 ')

    // $100 leaves checking between the two questions.
    await ctx.db.query(
      `UPDATE accounts SET balance_cents = balance_cents - 10000 WHERE name = 'Everyday Checking'`,
    )
    later(1)
    await ask('And after rent?')
    const { system, context, messages } = lastSent()
    expect(messages[1]).toEqual({ role: 'assistant', text: 'You have $3,250 in checking.' })
    expect(context).toContain('Checking $3,150 ')
    expect(context).not.toContain('$3,250')
    expect(system).toBe(CHAT_SYSTEM)
    expect(system).toContain(
      'Take every figure from the snapshot or a tool now, never from an earlier answer.',
    )
  })

  it('leaves the cached instructions, tools and snapshot the same on a follow-up', async () => {
    await ask('Can I afford a $600 bike?')
    await ask('What about next month?')
    const [first, second] = provider.conversed
    expect(second!.system).toBe(first!.system)
    expect(second!.tools).toEqual(first!.tools)
    expect(second!.context).toBe(first!.context)
  })
})
