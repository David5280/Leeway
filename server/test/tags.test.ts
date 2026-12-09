import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { changeLines } from '../src/chat/changeLines.js'
import type { AppContext } from '../src/context.js'
import { formatCents } from '../src/lib/money.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: AppContext
const { call, callError } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

/** A day and name for a charge whose amount is all a test needs. */
const DINNER = { date: '2026-11-10', name: 'Dinner' }

/** A charge on a bank account: positive cents are money out. */
async function charge(name: string, amountCents: number, date = '2026-11-10') {
  const { accountId } = await insertBankAccount(ctx.db)
  return insertBankTransaction(ctx.db, accountId, { date, name, amountCents })
}

describe('tagging a transaction', () => {
  it('keeps tags in lower case, once each, without a leading #', async () => {
    const id = await charge('Hotel', 24000)
    const tagged = await call('tag_transaction', {
      id,
      addTags: ['#Vacation ', 'vacation', 'Beach  Trip'],
    })
    expect(tagged.tags).toEqual(['vacation', 'beach trip'])
    expect((await call('list_transactions', {})).transactions[0]?.tags).toEqual([
      'vacation',
      'beach trip',
    ])
  })

  it('adds and takes off only the tags named, keeping the rest in order', async () => {
    const id = await charge('Hotel', 24000)
    await call('tag_transaction', { id, addTags: ['vacation', 'work'] })
    const changed = await call('tag_transaction', {
      id,
      addTags: ['travel', 'vacation'],
      removeTags: ['work', 'not there'],
    })
    expect(changed.tags).toEqual(['vacation', 'travel'])
    expect((await call('tag_transaction', { id })).tags).toEqual(['vacation', 'travel'])
  })

  it('refuses an empty or long tag, too many tags and an unknown transaction', async () => {
    const id = await charge('Hotel', 24000)
    expect(await callError('tag_transaction', { id, addTags: ['#'] })).toMatchObject({
      status: 400,
    })
    expect(await callError('tag_transaction', { id, addTags: ['x'.repeat(31)] })).toMatchObject({
      status: 400,
    })
    const nine = Array.from({ length: 9 }, (_, n) => `tag ${n}`)
    await call('tag_transaction', { id, addTags: nine })
    expect(await callError('tag_transaction', { id, addTags: ['one', 'two'] })).toMatchObject({
      status: 400,
      message: 'A transaction can have at most 10 tags',
    })
    expect(
      await callError('tag_transaction', { id: crypto.randomUUID(), addTags: ['vacation'] }),
    ).toMatchObject({ status: 404 })
  })

  it('finds the transactions with a tag, however it is typed', async () => {
    const hotel = await charge('Hotel', 24000)
    await charge('Groceries', 6000)
    await call('tag_transaction', { id: hotel, addTags: ['vacation', 'travel'] })
    const found = await call('list_transactions', { tag: '#Vacation' })
    expect(found.transactions.map((tx) => tx.id)).toEqual([hotel])
    expect(found.total).toBe(1)
  })
})

describe('what each tag came to', () => {
  it('adds up money out and in per tag, the most spent first, between two dates', async () => {
    const flight = await charge('Airline', 42000, '2026-10-02')
    const hotel = await charge('Hotel', 24000, '2026-10-04')
    const refund = await charge('Hotel', -5000, '2026-10-20')
    const gift = await charge('Gift shop', 3000, '2026-11-15')
    await call('tag_transaction', { id: flight, addTags: ['vacation'] })
    await call('tag_transaction', { id: hotel, addTags: ['vacation'] })
    await call('tag_transaction', { id: refund, addTags: ['vacation'] })
    await call('tag_transaction', { id: gift, addTags: ['wedding', 'vacation'] })

    expect(await call('get_tag_totals', {})).toEqual([
      {
        tag: 'vacation',
        spentCents: 69000,
        receivedCents: 5000,
        count: 4,
        firstDate: '2026-10-02',
        lastDate: '2026-11-15',
      },
      {
        tag: 'wedding',
        spentCents: 3000,
        receivedCents: 0,
        count: 1,
        firstDate: '2026-11-15',
        lastDate: '2026-11-15',
      },
    ])
    const october = await call('get_tag_totals', { start: '2026-10-01', end: '2026-10-31' })
    expect(october.map((t) => [t.tag, t.spentCents, t.count])).toEqual([['vacation', 66000, 3]])
  })

  it('leaves out transfers between own accounts and transactions left out of totals', async () => {
    const moved = await charge('To savings', 50000)
    const hidden = await charge('Duplicate', 1000)
    const kept = await charge('Dinner', 4000)
    const transfer = await call('create_category', { name: 'Moves', kind: 'transfer' })
    await call('update_transaction', { id: moved, categoryId: transfer.id })
    await call('update_transaction', { id: hidden, excluded: true })
    for (const id of [moved, hidden, kept])
      await call('tag_transaction', { id, addTags: ['party'] })
    const [party] = await call('get_tag_totals', {})
    expect(party).toMatchObject({ tag: 'party', spentCents: 4000, count: 1 })
  })

  it('counts pending charges only when the owner does, and nothing on a hidden account', async () => {
    const { accountId } = await insertBankAccount(ctx.db)
    const { accountId: hiddenAccount } = await insertBankAccount(ctx.db, { hidden: true })
    const posted = await insertBankTransaction(ctx.db, accountId, { ...DINNER, amountCents: 4000 })
    const pending = await insertBankTransaction(ctx.db, accountId, {
      ...DINNER,
      amountCents: 20000,
      pending: true,
    })
    const elsewhere = await insertBankTransaction(ctx.db, hiddenAccount, {
      ...DINNER,
      amountCents: 900,
    })
    for (const id of [posted, pending, elsewhere]) {
      await call('tag_transaction', { id, addTags: ['trip'] })
    }
    expect((await call('get_tag_totals', {}))[0]?.spentCents).toBe(24000)
    await call('update_settings', { includePending: false })
    expect((await call('get_tag_totals', {}))[0]?.spentCents).toBe(4000)
  })

  it('counts a split transaction in full under its tag', async () => {
    const id = await charge('Market', 6000)
    const household = await call('create_category', { name: 'Household' })
    await call('split_transaction', {
      id,
      parts: [{ categoryId: household.id, amountCents: 1500 }],
    })
    await call('tag_transaction', { id, addTags: ['party'] })
    expect((await call('get_tag_totals', {}))[0]?.spentCents).toBe(6000)
  })
})

describe('the tags in use', () => {
  it('lists every tag, the most used first, counting transactions left out of totals', async () => {
    const hotel = await charge('Hotel', 24000)
    const lunch = await charge('Lunch', 1500)
    const left = await charge('Work dinner', 9000)
    await call('update_transaction', { id: left, excluded: true })
    await call('tag_transaction', { id: hotel, addTags: ['vacation'] })
    await call('tag_transaction', { id: lunch, addTags: ['vacation', 'food'] })
    await call('tag_transaction', { id: left, addTags: ['reimbursable'] })
    expect(await call('list_tags', {})).toEqual(['vacation', 'food', 'reimbursable'])
  })
})

describe('offering tags in Chat', () => {
  it('names the transaction and the tags it adds, leaving out an empty list', async () => {
    const id = await charge('Hotel', 24000)
    const tagging = await changeLines(
      ctx.db,
      'tag_transaction',
      { id, addTags: ['vacation', 'travel'], removeTags: [] },
      formatCents,
    )
    expect(tagging).toEqual([
      { label: 'Transaction', value: 'Hotel, Nov 10' },
      { label: 'Add tags', value: 'vacation, travel' },
    ])
  })
})
