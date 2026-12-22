// Chat's conversations: started and named by their first question, over after
// a break, listed, searched, renamed, pinned and deleted. And asking in one:
// it goes on where it was, and an answer to one just deleted is not kept.
// Every call goes to a fake provider.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { runAction } from '../src/actions/action.js'
import { getChatAction } from '../src/actions/chat.js'
import {
  deleteChatConversationAction,
  listChatConversationsAction,
  updateChatConversationAction,
} from '../src/actions/chatConversations.js'
import { openTurn, type ChatEvent } from '../src/chat/turn.js'
import { isAnswering } from '../src/domain/chat/answering.js'
import {
  conversationTitle,
  currentConversation,
  deleteConversation,
  getConversation,
  listConversations,
  ownTitle,
  updateConversation,
} from '../src/domain/chat/conversations.js'
import { CONVERSATION_BREAK_MS } from '../src/domain/chat/limits.js'
import { listMessages, saveExchange } from '../src/domain/chat/store.js'
import type { AppError } from '../src/errors.js'
import { gatewayFor, says, type FakeProvider } from './fixtures/ai.js'
import { everythingSaid, keepQuestion } from './fixtures/chat.js'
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

/** Keeps a question at the given time, and gives the conversation it is in. */
const keep = async (question: string, at: string, conversationId?: string) =>
  (await keepQuestion(ctx, question, { at: new Date(at), conversationId })).conversation

const titles = async (search?: string) =>
  (await listConversations(ctx.db, search)).map((conversation) => conversation.title)

const refusalOf = (work: Promise<unknown>) =>
  work.then(
    () => null,
    (error: unknown) => error as AppError,
  )

describe('a conversation title', () => {
  it('is the question on one line, cut at a word when long', () => {
    expect(conversationTitle('  Saving   for\nthe wedding? ')).toBe('Saving for the wedding?')
    const long = conversationTitle(`How much should I put toward ${'the car loan '.repeat(6)}`)
    expect(long).toBe('How much should I put toward the car loan the car loan the…')
    expect(long.length).toBeLessThanOrEqual(60)
    expect(conversationTitle('x'.repeat(80))).toBe(`${'x'.repeat(59)}…`)
  })

  it('is kept as the owner typed it, refused when empty or too long', () => {
    expect(ownTitle('  Wedding   fund ')).toBe('Wedding fund')
    expect(() => ownTitle('   ')).toThrow('Give the conversation a name.')
    expect(() => ownTitle('x'.repeat(61))).toThrow("Keep a conversation's name to 60 characters.")
  })
})

describe('keeping an exchange', () => {
  it('starts a conversation named after the question that opens it', async () => {
    const started = await keep('Plan the wedding fund?', '2026-12-09T10:00:00Z')
    expect(started).toEqual({
      id: expect.any(String),
      title: 'Plan the wedding fund?',
      pinned: false,
      createdAt: '2026-12-09T10:00:00.000Z',
      activeAt: '2026-12-09T10:00:00.000Z',
    })
    expect(await listConversations(ctx.db)).toEqual([started])
  })

  it('goes on in the conversation it was asked in, which keeps its name', async () => {
    const { id } = await keep('Rent?', '2026-12-09T10:00:00Z')
    const later = await keep('And power?', '2026-12-09T11:00:00Z', id)
    expect(later).toMatchObject({ id, title: 'Rent?', activeAt: '2026-12-09T11:00:00.000Z' })
    expect((await listMessages(ctx.db, id)).map((message) => message.text)).toEqual([
      'Rent?',
      'Rent? Yes.',
      'And power?',
      'And power? Yes.',
    ])
  })

  it('keeps nothing, and starts nothing, once its conversation is deleted', async () => {
    const { id } = await keep('Rent?', '2026-12-09T10:00:00Z')
    await deleteConversation(ctx.db, id)
    const late = { question: 'And power?', answer: 'Yes.', at: ctx.now(), conversationId: id }
    expect(await saveExchange(ctx.db, late)).toBeNull()
    expect(await everythingSaid(ctx)).toEqual([])
    expect(await listConversations(ctx.db)).toEqual([])
  })

  it('starts no conversation when its answer cannot be kept', async () => {
    const empty = { question: 'Rent?', answer: '', at: ctx.now(), conversationId: null }
    await expect(saveExchange(ctx.db, empty)).rejects.toThrow()
    expect(await listConversations(ctx.db)).toEqual([])
  })
})

describe('the conversation going on now', () => {
  it('is the one last used, until nothing was asked for the length of a break', async () => {
    expect(await currentConversation(ctx.db, ctx.now())).toBeNull()
    await keep('Older?', '2026-12-09T17:00:00Z')
    const latest = await keep('Rent?', '2026-12-09T17:50:00Z')
    const after = (ms: number) => new Date(Date.parse(latest.activeAt) + ms)
    expect(await currentConversation(ctx.db, after(CONVERSATION_BREAK_MS - 1))).toEqual(latest)
    expect(await currentConversation(ctx.db, after(CONVERSATION_BREAK_MS))).toBeNull()
  })

  it('can be an old one the owner opened and asked in again', async () => {
    const old = await keep('Car?', '2026-11-01T10:00:00Z')
    await keep('Rent?', '2026-12-09T17:40:00Z')
    await keep('And the car?', '2026-12-09T17:50:00Z', old.id)
    expect((await currentConversation(ctx.db, ctx.now()))!.id).toBe(old.id)
  })
})

describe('the list of conversations', () => {
  it('has pinned ones first, then the most recently used', async () => {
    const old = await keep('Old?', '2026-12-01T00:00:00Z')
    const busy = await keep('Busy?', '2026-12-02T00:00:00Z')
    await keep('Fresh?', '2026-12-05T00:00:00Z')
    await keep('More?', '2026-12-08T00:00:00Z', busy.id)
    await updateConversation(ctx.db, old.id, { pinned: true })
    expect(await titles()).toEqual(['Old?', 'Busy?', 'Fresh?'])
  })

  it('finds words in a name or in anything said, in any case', async () => {
    const trip = await keep('Lisbon in May?', '2026-12-01T00:00:00Z')
    await keep('What about hotels?', '2026-12-01T00:01:00Z', trip.id)
    await keep('Rent?', '2026-12-02T00:00:00Z')
    await updateConversation(ctx.db, trip.id, { title: 'Big trip' })
    expect(await titles('BIG')).toEqual(['Big trip'])
    // Said in it, though no longer in its name; found once however often it was said.
    expect(await titles('lisbon')).toEqual(['Big trip'])
    expect(await titles(' hotels ')).toEqual(['Big trip'])
    expect(await titles('car')).toEqual([])
    expect(await titles('   ')).toHaveLength(2)
  })

  it('takes % and _ as typed, not as wildcards', async () => {
    await keep('Is 5% good?', '2026-12-01T00:00:00Z')
    await keep('Is 5 good?', '2026-12-02T00:00:00Z')
    expect(await titles('5%')).toEqual(['Is 5% good?'])
    expect(await titles('_')).toEqual([])
  })
})

describe('changing a conversation', () => {
  it('renames, pins and unpins one, and refuses one that is gone', async () => {
    const { id } = await keep('Car?', '2026-12-01T00:00:00Z')
    expect(await updateConversation(ctx.db, id, { title: ' Car loan ' })).toMatchObject({
      title: 'Car loan',
      pinned: false,
    })
    expect(await updateConversation(ctx.db, id, { pinned: true })).toMatchObject({
      title: 'Car loan',
      pinned: true,
    })
    const gone = await refusalOf(updateConversation(ctx.db, MISSING, { pinned: false }))
    expect(gone?.code).toBe('not_found')
    expect((await refusalOf(getConversation(ctx.db, MISSING)))?.message).toBe(
      'That conversation not found',
    )
  })

  it('deletes one with everything said in it, leaving the rest', async () => {
    const { id } = await keep('Car?', '2026-12-09T10:00:00Z')
    await keep('Rent?', '2026-12-09T11:00:00Z')
    await deleteConversation(ctx.db, id)
    expect(await titles()).toEqual(['Rent?'])
    expect(await everythingSaid(ctx)).toEqual([
      ['user', 'Rent?'],
      ['assistant', 'Rent? Yes.'],
    ])
    expect((await refusalOf(deleteConversation(ctx.db, id)))?.code).toBe('not_found')
  })
})

describe('asking in a conversation', () => {
  /** Asks a question where given and waits for the whole answer, returning the last event. */
  async function ask(question: string, conversationId?: string): Promise<ChatEvent> {
    provider.steps = [says('Fine.')]
    const events: ChatEvent[] = []
    const turn = await openTurn(ctx, question, () => {}, { conversationId })
    await turn.run((event) => events.push(event))
    return events.at(-1)!
  }

  it('starts one with a first question, and says which', async () => {
    const done = await ask('Plan a trip to Lisbon?')
    const [started] = await listConversations(ctx.db)
    expect(started!.title).toBe('Plan a trip to Lisbon?')
    expect(done).toMatchObject({ type: 'done', conversation: started })
  })

  it('goes on in the one given', async () => {
    const { id } = await keep('Car?', '2026-11-01T10:00:00Z')
    expect(await ask('And by when?', id)).toMatchObject({
      type: 'done',
      conversation: { id, title: 'Car?', activeAt: ctx.now().toISOString() },
    })
    expect(await listConversations(ctx.db)).toHaveLength(1)
  })

  it('refuses a deleted one before anything is sent', async () => {
    const refused = await refusalOf(openTurn(ctx, 'Hello?', () => {}, { conversationId: MISSING }))
    expect(refused?.code).toBe('not_found')
    expect(isAnswering(ctx.db)).toBe(false)
    expect(provider.conversed).toHaveLength(0)
  })

  it('keeps nothing when it is deleted while the question is answered', async () => {
    const { id } = await keep('Car?', '2026-12-09T17:50:00Z')
    let release = () => {}
    provider.gate = new Promise((resolve) => (release = resolve))
    const events: ChatEvent[] = []
    const turn = await openTurn(ctx, 'Hello?', () => {}, { conversationId: id })
    const running = turn.run((event) => events.push(event))
    await vi.waitFor(() => expect(provider.conversed).toHaveLength(1))
    await runAction(ctx, deleteChatConversationAction, { id })
    release()
    await running
    expect(events.at(-1)).toEqual({ type: 'cleared' })
    expect(await everythingSaid(ctx)).toEqual([])
    expect(await listConversations(ctx.db)).toEqual([])
  })
})

describe('the conversation actions', () => {
  it('read the one asked for, the one going on, or none', async () => {
    const old = await keep('Car?', '2026-11-01T10:00:00Z')
    const none = await runAction(ctx, getChatAction, {})
    expect(none).toMatchObject({ conversation: null, messages: [], changes: [] })

    const now = await keep('Rent?', '2026-12-09T17:50:00Z')
    const current = await runAction(ctx, getChatAction, {})
    expect(current.conversation).toEqual(now)
    expect(current.messages.map((message) => message.text)).toEqual(['Rent?', 'Rent? Yes.'])

    const opened = await runAction(ctx, getChatAction, { conversationId: old.id })
    expect(opened.conversation).toEqual(old)
    expect(opened.messages.map((message) => message.text)).toEqual(['Car?', 'Car? Yes.'])
    const gone = await refusalOf(runAction(ctx, getChatAction, { conversationId: MISSING }))
    expect(gone?.code).toBe('not_found')
  })

  it('list every one, or those a search finds', async () => {
    await keep('Car?', '2026-11-01T10:00:00Z')
    await keep('Rent?', '2026-12-09T17:50:00Z')
    const listed = async (input: { search?: string }) =>
      (await runAction(ctx, listChatConversationsAction, input)).conversations.map((c) => c.title)
    expect(await listed({})).toEqual(['Rent?', 'Car?'])
    expect(await listed({ search: 'car' })).toEqual(['Car?'])
  })

  it('rename or pin, and refuse a change with neither', async () => {
    const { id } = await keep('Car?', '2026-11-01T10:00:00Z')
    const renamed = await runAction(ctx, updateChatConversationAction, { id, title: 'Loan' })
    expect(renamed.title).toBe('Loan')
    const pinned = await runAction(ctx, updateChatConversationAction, { id, pinned: true })
    expect(pinned.pinned).toBe(true)
    const neither = await refusalOf(runAction(ctx, updateChatConversationAction, { id }))
    expect(neither?.code).toBe('invalid_input')
  })

  it('delete one', async () => {
    const { id } = await keep('Car?', '2026-11-01T10:00:00Z')
    expect(await runAction(ctx, deleteChatConversationAction, { id })).toEqual({ deleted: id })
    expect(await listConversations(ctx.db)).toEqual([])
  })
})
