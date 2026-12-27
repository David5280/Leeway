// Changes Chat offers: kept with plain lines built from the input that will
// run, shown under the answer that offered them, and made only when the
// owner taps, once. Every call goes to a fake provider.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { runAction } from '../src/actions/action.js'
import { createCategoryAction } from '../src/actions/categories.js'
import {
  declineChatChangeAction,
  getChatAction,
  makeChatChangeAction,
} from '../src/actions/chat.js'
import { labelOf, valueOf } from '../src/chat/changeLines.js'
import { MAX_OFFERS } from '../src/chat/changes.js'
import { CHAT_SYSTEM } from '../src/chat/prompt.js'
import { chatToolList } from '../src/chat/tools.js'
import { openTurn, type ChatEvent } from '../src/chat/turn.js'
import { deleteConversation } from '../src/domain/chat/conversations.js'
import { AppError } from '../src/errors.js'
import type { FakeProvider } from './fixtures/ai.js'
import { keepQuestion } from './fixtures/chat.js'
import { calls, gatewayFor, says } from './fixtures/ai.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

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
  ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  const gateway = gatewayFor(ctx)
  ctx.ai = gateway.ai
  provider = gateway.provider
})

/** Asks a question and waits for the whole answer. */
async function ask(question: string): Promise<ChatEvent[]> {
  const turn = await openTurn(ctx, question, (error) => {
    throw error
  })
  const events: ChatEvent[] = []
  await turn.run((event) => events.push(event))
  return events
}

/** The tool results sent back after the first step. */
function firstResults() {
  const message = provider.conversed[1]!.messages.at(-1)!
  if (message.role !== 'tool_results') throw new Error('No tool results were sent')
  return message.results
}

const dining = () =>
  runAction(ctx, createCategoryAction, { name: 'Dining', color: '#aa3355', budgetCents: 30000 })

const budgetOf = async (id: string) =>
  (
    await ctx.db.query<{ cents: string }>(
      'SELECT budget_cents AS cents FROM categories WHERE id = $1',
      [id],
    )
  ).rows[0]!.cents

/** Offers one change in an answer, then returns the change as get_chat shows it. */
async function offered(name: string, input: unknown) {
  provider.steps = [calls([{ id: 'c1', name, input }]), says('Tap to make it.')]
  await ask('Can you change that?')
  return (await runAction(ctx, getChatAction, {})).changes
}

describe('offering a change', () => {
  it('tells the model it may only offer edits, which it reads as tools', () => {
    const names = chatToolList().map((tool) => tool.name)
    expect(names).toContain('update_category')
    expect(names).toContain('create_pension')
    expect(names).not.toContain('delete_bill')
    expect(names).not.toContain('update_settings')
    const tool = chatToolList().find((one) => one.name === 'update_category')!
    expect(tool.description).toMatch(/^Offers this change to the owner/)
    expect(CHAT_SYSTEM).toContain('the owner makes it with a tap under your answer')
  })

  it('keeps it under the answer with lines built from the input, and changes nothing yet', async () => {
    const category = await dining()
    const changes = await offered('update_category', { id: category.id, budgetCents: 40000 })

    expect(changes).toEqual([
      {
        id: expect.any(String),
        messageId: expect.any(String),
        title: 'Update a category',
        lines: [
          { label: 'Category', value: 'Dining' },
          { label: 'Budget', value: '$400' },
        ],
        status: 'offered',
      },
    ])
    const { messages } = await runAction(ctx, getChatAction, {})
    expect(changes[0]!.messageId).toBe(messages.at(-1)!.id)
    expect(await budgetOf(category.id)).toBe(30000)
    // The model hears it was offered, never the lines or any name in them.
    const [result] = firstResults()
    expect(result).toMatchObject({ isError: false })
    expect(result!.content).toContain('Nothing has changed yet')
    expect(result!.content).not.toContain('Dining')
  })

  it('offers to mark a purchase as on a 0% plan, by its card', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'Store Card', type: 'credit' })
    const couch = { name: 'Couch', amountCents: 120_000, months: 12, startedOn: '2026-10-20' }
    const [change] = await offered('add_payment_plan', { accountId, ...couch })
    expect(change).toMatchObject({
      title: 'Add a 0% payment plan',
      lines: [
        { label: 'Account', value: 'Store Card' },
        { label: 'Name', value: 'Couch' },
        { label: 'Amount', value: '$1,200' },
        { label: 'Months', value: '12' },
        { label: 'Started on', value: '2026-10-20' },
      ],
    })
  })

  it('names transactions by payee and day, and says how many more', async () => {
    const category = await dining()
    const { accountId: account } = await insertBankAccount(ctx.db)
    const ids = []
    for (const day of ['01', '02', '03', '04']) {
      ids.push(
        await insertBankTransaction(ctx.db, account, {
          date: `2026-11-${day}`,
          name: 'TST* TACO',
          merchantName: 'Taco Spot',
          amountCents: 1200,
        }),
      )
    }
    const [change] = await offered('categorize_transactions', { ids, categoryId: category.id })
    expect(change!.lines).toEqual([
      {
        label: 'Transactions',
        value: 'Taco Spot, Nov 1; Taco Spot, Nov 2; Taco Spot, Nov 3 and 1 more',
      },
      { label: 'Category', value: 'Dining' },
    ])
  })

  it('refuses bad input, a missing thing, or too many, as the tool’s error, and keeps none of them', async () => {
    provider.steps = [
      calls([
        { id: 'c1', name: 'update_category', input: { id: 'not-an-id' } },
        {
          id: 'c2',
          name: 'update_goal',
          input: { id: '00000000-0000-4000-8000-000000000000', name: 'Trip' },
        },
      ]),
      says('Sorry.'),
    ]
    await ask('Change it')
    const [bad, missing] = firstResults()
    expect(bad).toMatchObject({ isError: true })
    expect(missing).toEqual({ id: 'c2', content: 'Goal not found', isError: true })
    expect((await runAction(ctx, getChatAction, {})).changes).toEqual([])
  })

  it(`offers at most ${MAX_OFFERS} changes in one answer`, async () => {
    const category = await dining()
    const change = (id: string) => ({
      id,
      name: 'update_category',
      input: { id: category.id, budgetCents: 1 },
    })
    provider.steps = [calls(['a', 'b', 'c', 'd'].map(change)), says('Done.')]
    await ask('Change it four times')
    expect(firstResults().map((result) => result.isError)).toEqual([false, false, false, true])
    expect((await runAction(ctx, getChatAction, {})).changes).toHaveLength(MAX_OFFERS)
  })

  it('drops what an answer offered when that answer is not kept', async () => {
    const category = await dining()
    // A conversation deleted while it answers, so the answer has none to join.
    const { conversation } = await keepQuestion(ctx, 'Am I on track?')
    let release = () => {}
    provider.gate = new Promise((resolve) => (release = resolve))
    provider.steps = [
      calls([{ id: 'c1', name: 'update_category', input: { id: category.id, budgetCents: 1 } }]),
      says('Tap to make it.'),
    ]
    const running = (
      await openTurn(ctx, 'Change it', () => {}, { conversationId: conversation.id })
    ).run(() => {})
    await deleteConversation(ctx.db, conversation.id)
    release()
    await running
    const { rowCount } = await ctx.db.query('SELECT 1 FROM chat_changes')
    expect(rowCount).toBe(0)
  })
})

describe('making or turning down a change', () => {
  it('makes it exactly as offered, once', async () => {
    const category = await dining()
    const [change] = await offered('update_category', { id: category.id, budgetCents: 40000 })

    expect(await runAction(ctx, makeChatChangeAction, { id: change!.id })).toEqual({
      made: change!.id,
    })
    expect(await budgetOf(category.id)).toBe(40000)
    expect((await runAction(ctx, getChatAction, {})).changes[0]!.status).toBe('made')
    // A second tap never runs it again.
    const again = await runAction(ctx, makeChatChangeAction, { id: change!.id }).catch(
      (e: unknown) => e,
    )
    expect(again).toMatchObject({ code: 'conflict' })
  })

  it('turns one down, after which it cannot be made', async () => {
    const category = await dining()
    const [change] = await offered('update_category', { id: category.id, budgetCents: 40000 })

    await runAction(ctx, declineChatChangeAction, { id: change!.id })
    expect((await runAction(ctx, getChatAction, {})).changes[0]!.status).toBe('declined')
    await expect(runAction(ctx, makeChatChangeAction, { id: change!.id })).rejects.toBeInstanceOf(
      AppError,
    )
    expect(await budgetOf(category.id)).toBe(30000)
  })

  it('offers it again when it fails to run, and refuses one that does not exist', async () => {
    const category = await dining()
    const [change] = await offered('update_category', { id: category.id, budgetCents: 40000 })
    await ctx.db.query('DELETE FROM categories WHERE id = $1', [category.id])

    await expect(runAction(ctx, makeChatChangeAction, { id: change!.id })).rejects.toMatchObject({
      code: 'not_found',
    })
    expect((await runAction(ctx, getChatAction, {})).changes[0]!.status).toBe('offered')
    await expect(
      runAction(ctx, declineChatChangeAction, { id: '00000000-0000-4000-8000-000000000000' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})

describe('change lines', () => {
  const money = (cents: number) => `$${cents / 100}`

  it('reads a field name as words, without its unit', () => {
    expect(labelOf('budgetCents')).toBe('Budget')
    expect(labelOf('matchType')).toBe('Match type')
    expect(labelOf('warnAtPercent')).toBe('Warn at')
  })

  it('reads each kind of value plainly', () => {
    expect(valueOf('budgetCents', 40000, money)).toBe('$400')
    expect(valueOf('warnAtPercent', 80, money)).toBe('80%')
    expect(valueOf('serviceYears', 6, money)).toBe('6')
    expect(valueOf('trackPace', true, money)).toBe('Yes')
    expect(valueOf('excluded', false, money)).toBe('No')
    expect(valueOf('budgetCents', null, money)).toBe('None')
    expect(valueOf('matchType', 'starts_with', money)).toBe('starts with')
    expect(valueOf('providerCategories', ['FOOD', 'BARS'], money)).toBe('FOOD, BARS')
    expect(valueOf('contribution', { kind: 'percent', percent: 11 }, money)).toBe('11% of pay')
    expect(valueOf('contribution', { kind: 'amount', cents: 25000 }, money)).toBe('$250')
    expect(valueOf('other', { a: 1 }, money)).toBe('{"a":1}')
  })
})
