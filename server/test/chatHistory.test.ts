// Which past messages go with a question in Chat: its own conversation's
// latest, small enough to send with every call, and no other's. And what the
// model gets with a follow-up: the words it follows, with figures read again.
// Every call goes to a fake provider.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { HISTORY_MAX_CHARS, HISTORY_MESSAGES, historyFor } from '../src/chat/history.js'
import { CHAT_SYSTEM } from '../src/chat/prompt.js'
import { openTurn, type ChatEvent } from '../src/chat/turn.js'
import type { ChatMessage } from '../src/domain/chat/store.js'
import { actionCaller } from './actionCaller.js'
import { gatewayFor, says, type FakeProvider } from './fixtures/ai.js'
import { keepQuestion } from './fixtures/chat.js'
import { seedFinances } from './fixtures/finances.js'
import { createTestContext, resetData } from './helpers.js'

/** A question and its answer, as kept. */
function exchange(question: string, answer = `${question} Yes.`): ChatMessage[] {
  const kept = { id: '1', createdAt: '2026-11-17T18:00:00.000Z' }
  return [
    { ...kept, role: 'user', text: question },
    { ...kept, role: 'assistant', text: answer },
  ]
}

describe('the history sent with a question', () => {
  it('is what was said, in order', () => {
    expect(historyFor(exchange('Rent?'))).toEqual([
      { role: 'user', text: 'Rent?' },
      { role: 'assistant', text: 'Rent? Yes.' },
    ])
    expect(historyFor([])).toEqual([])
  })

  it('keeps to the latest ten questions', () => {
    const past = Array.from({ length: 12 }, (_, index) => exchange(`Q${index}?`)).flat()
    const history = historyFor(past)
    expect(history).toHaveLength(HISTORY_MESSAGES)
    expect(history[0]).toEqual({ role: 'user', text: 'Q2?' })
  })

  it('leaves out what is too long to send, never opening with an answer', () => {
    // This answer fits on its own, but its question does not fit with it.
    const long = 'x'.repeat(HISTORY_MAX_CHARS - 'Rent?Rent? Yes.'.length)
    expect(historyFor([...exchange('Old?', long), ...exchange('Rent?')])).toEqual(
      historyFor(exchange('Rent?')),
    )
  })
})

describe('following up on a question', () => {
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
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    const gateway = gatewayFor(ctx)
    ctx.ai = gateway.ai
    provider = gateway.provider
  })

  /** Asks a question, answered with the given words, and returns the conversation it is in. */
  async function ask(question: string, answer = 'Fine.', conversationId?: string) {
    provider.steps = [says(answer)]
    const events: ChatEvent[] = []
    const turn = await openTurn(ctx, question, () => {}, { conversationId })
    await turn.run((event) => events.push(event))
    const done = events.at(-1)!
    if (done.type !== 'done') throw new Error(`Not answered: ${JSON.stringify(done)}`)
    return done.conversation.id
  }
  const lastSent = () => provider.conversed.at(-1)!

  it('sends the question it follows, and its answer', async () => {
    const id = await ask('Can I afford a $600 bike?', 'Yes, from savings.')
    await ask('What about next month?', 'Yes.', id)
    expect(lastSent().messages).toEqual([
      { role: 'user', text: 'Can I afford a $600 bike?' },
      { role: 'assistant', text: 'Yes, from savings.' },
      { role: 'user', text: 'What about next month?' },
    ])
  })

  it("sends a conversation's history however old, and nothing from another", async () => {
    const old = await keepQuestion(ctx, 'Car?', { at: new Date('2026-08-01T10:00:00Z') })
    await keepQuestion(ctx, 'Rent?')
    await ask('And by when?', 'June.', old.conversation.id)
    expect(lastSent().messages.map((message) => 'text' in message && message.text)).toEqual([
      'Car?',
      'Car? Yes.',
      'And by when?',
    ])
    await ask('How am I doing?')
    expect(lastSent().messages).toEqual([{ role: 'user', text: 'How am I doing?' }])
  })

  it('sends figures read again, and says earlier ones may be out of date', async () => {
    await seedFinances(ctx, caller)
    const id = await ask('What is in checking?', 'You have $3,250 in checking.')
    expect(lastSent().context).toContain('Checking $3,250 ')

    // $100 leaves checking between the two questions.
    await ctx.db.query(
      `UPDATE accounts SET balance_cents = balance_cents - 10000 WHERE name = 'Everyday Checking'`,
    )
    await ask('And after rent?', 'Less.', id)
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
    const id = await ask('Can I afford a $600 bike?')
    await ask('What about next month?', 'Yes.', id)
    const [first, second] = provider.conversed
    expect(second!.system).toBe(first!.system)
    expect(second!.tools).toEqual(first!.tools)
    expect(second!.context).toBe(first!.context)
  })
})
