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

/** A charge on a bank account: positive cents are money out. */
async function charge(name: string, amountCents: number, date = '2026-11-10') {
  const { accountId } = await insertBankAccount(ctx.db)
  return insertBankTransaction(ctx.db, accountId, { date, name, amountCents })
}

describe('tagging a transaction', () => {
  it('keeps tags in lower case, once each, without a leading #', async () => {
    const id = await charge('Hotel', 24000)
    const tagged = await call('set_tags', { id, tags: ['#Vacation ', 'vacation', 'Beach  Trip'] })
    expect(tagged.tags).toEqual(['vacation', 'beach trip'])
    expect((await call('list_transactions', {})).transactions[0]?.tags).toEqual([
      'vacation',
      'beach trip',
    ])
  })

  it('replaces the tags it had, and an empty list clears them', async () => {
    const id = await charge('Hotel', 24000)
    await call('set_tags', { id, tags: ['vacation'] })
    expect((await call('set_tags', { id, tags: ['work'] })).tags).toEqual(['work'])
    expect((await call('set_tags', { id, tags: [] })).tags).toEqual([])
  })

  it('refuses an empty or long tag, too many tags and an unknown transaction', async () => {
    const id = await charge('Hotel', 24000)
    expect(await callError('set_tags', { id, tags: ['#'] })).toMatchObject({ status: 400 })
    expect(await callError('set_tags', { id, tags: ['x'.repeat(31)] })).toMatchObject({
      status: 400,
    })
    const eleven = Array.from({ length: 11 }, (_, n) => `tag ${n}`)
    expect(await callError('set_tags', { id, tags: eleven })).toMatchObject({ status: 400 })
    expect(
      await callError('set_tags', { id: crypto.randomUUID(), tags: ['vacation'] }),
    ).toMatchObject({ status: 404 })
  })

  it('finds the transactions with a tag, however it is typed', async () => {
    const hotel = await charge('Hotel', 24000)
    await charge('Groceries', 6000)
    await call('set_tags', { id: hotel, tags: ['vacation', 'travel'] })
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
    await call('set_tags', { id: flight, tags: ['vacation'] })
    await call('set_tags', { id: hotel, tags: ['vacation'] })
    await call('set_tags', { id: refund, tags: ['vacation'] })
    await call('set_tags', { id: gift, tags: ['wedding', 'vacation'] })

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
    for (const id of [moved, hidden, kept]) await call('set_tags', { id, tags: ['party'] })
    const [party] = await call('get_tag_totals', {})
    expect(party).toMatchObject({ tag: 'party', spentCents: 4000, count: 1 })
  })

  it('counts a split transaction in full under its tag', async () => {
    const id = await charge('Market', 6000)
    const household = await call('create_category', { name: 'Household' })
    await call('split_transaction', {
      id,
      parts: [{ categoryId: household.id, amountCents: 1500 }],
    })
    await call('set_tags', { id, tags: ['party'] })
    expect((await call('get_tag_totals', {}))[0]?.spentCents).toBe(6000)
  })
})

describe('offering tags in Chat', () => {
  it('names the transaction and lists the tags, or None to clear them', async () => {
    const id = await charge('Hotel', 24000)
    const tagging = await changeLines(
      ctx.db,
      'set_tags',
      { id, tags: ['vacation', 'travel'] },
      formatCents,
    )
    expect(tagging).toEqual([
      { label: 'Transaction', value: 'Hotel, Nov 10' },
      { label: 'Tags', value: 'vacation, travel' },
    ])
    const clearing = await changeLines(ctx.db, 'set_tags', { id, tags: [] }, formatCents)
    expect(clearing[1]).toEqual({ label: 'Tags', value: 'None' })
  })
})
