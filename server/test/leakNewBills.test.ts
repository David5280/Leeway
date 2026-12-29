// The heads up on a bill's first charge: how it is worded, what counts as
// one, and what leaves it out. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { newBillAlert } from '../src/domain/leaks/newBillAlert.js'
import { refreshInbox } from '../src/domain/notifications/notifier.js'
import { actionCaller } from './actionCaller.js'
import { everyday, leakFormat } from './fixtures/leaks.js'
import { createTestContext, insertBankTransaction, resetData } from './helpers.js'
import { withoutUuids } from './uuids.js'

const POWER = 'RENT_AND_UTILITIES_GAS_AND_ELECTRICITY'

describe('a bill charged for the first time', () => {
  let ctx: AppContext & { setNow: (now: Date) => void }
  let accountId: string
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    accountId = (await everyday(ctx.db)).accountId
    // History long enough to know who is new.
    await charge('2026-06-01', 'CORNER SHOP', 'GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE')
  })

  /** $120 to this merchant on this day, filed by the bank under this code. */
  const charge = (date: string, name: string, detailed: string, amountCents = 12_000) =>
    insertBankTransaction(ctx.db, accountId, {
      ...{ date, name, merchantName: null, amountCents, detailed },
      primary: detailed.startsWith('RENT') ? 'RENT_AND_UTILITIES' : 'GENERAL_MERCHANDISE',
    })
  const newBills = async () =>
    (await call('list_alerts')).filter((alert) => alert.kind === 'new_bill')

  it('is told once, on its first charge, with no mask in its words', async () => {
    const first = await charge('2026-11-12', 'ACME POWER COMPANY 4417', POWER)
    await charge('2026-11-16', 'ACME POWER COMPANY 4417', POWER, 3_000)
    const [alert, ...more] = await newBills()
    expect(more).toEqual([])
    expect(alert).toMatchObject({
      ...{ severity: 'info', accountId, amountCents: 12_000, date: '2026-11-12' },
      charge: { id: first, previousCents: null, previousId: null },
    })
    expect(alert!.message).toContain('for the first time: $120 on Nov 12. If it will keep coming')
    expect(withoutUuids(JSON.stringify(alert))).not.toContain('4417')
  })

  it('names the merchant only when it is safe to', () => {
    const paid = {
      ...{ id: 'first', date: '2026-11-12', name: 'ACME POWER', merchantName: null },
      ...{ amountCents: 12_000, categoryId: null },
      ...{ providerCategoryPrimary: null, providerCategoryDetailed: null },
    }
    const words = (merchant: string | null) =>
      newBillAlert(paid, { accountId: 'a', accountName: 'Card', merchant }, leakFormat).summary
    expect(words('Acme Power')).toBe('Acme Power charged you for the first time: $120 on Nov 12.')
    expect(words(null)).toBe(
      'Something that looks like a bill charged you for the first time: $120 on Nov 12.',
    )
  })

  it('tells of rent without naming who it was paid to', async () => {
    await charge('2026-11-12', 'PAT EXAMPLE', 'RENT_AND_UTILITIES_RENT')
    const [alert] = await newBills()
    expect(alert!.charge!.merchant).toBeNull()
    expect(JSON.stringify(alert)).not.toMatch(/pat/i)
  })

  it.each<[string, () => Promise<unknown>]>([
    [
      'a charge the bank files as shopping',
      () => charge('2026-11-12', 'NEW SHOP', 'GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE'),
    ],
    [
      'a merchant seen before',
      async () => {
        await charge('2026-07-12', 'ACME POWER COMPANY', POWER)
        await charge('2026-11-12', 'ACME POWER COMPANY', POWER)
      },
    ],
    ['one older than a month', () => charge('2026-10-18', 'ACME POWER COMPANY', POWER)],
  ])('leaves out %s', async (_, spend) => {
    await spend()
    expect(await newBills()).toEqual([])
  })

  it('says nothing while the history is too short to know who is new', async () => {
    await resetData(ctx.db)
    accountId = (await everyday(ctx.db)).accountId
    await charge('2026-10-01', 'CORNER SHOP', 'GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE')
    await charge('2026-11-12', 'ACME POWER COMPANY', POWER)
    expect(await newBills()).toEqual([])
  })

  it('goes once a bill tracks it, by its name or by its category and amount', async () => {
    const id = await charge('2026-11-12', 'ACME POWER COMPANY', POWER)
    const { id: categoryId } = await call('create_category', { name: 'Power', kind: 'expense' })
    await call('update_transaction', { id, categoryId })
    const power = { name: 'Power', amountCents: 12_000, cadence: 'month', anchorDate: '2026-12-12' }
    for (const by of [{ matchPattern: 'acme power' }, { categoryId }]) {
      expect(await newBills()).toHaveLength(1)
      expect(await call('bill_of_transaction', { id })).toBeNull()
      const bill = await call('create_bill', { ...power, ...by })
      expect(await newBills()).toEqual([])
      expect(await call('bill_of_transaction', { id })).toEqual({ id: bill.id, name: 'Power' })
      await call('delete_bill', { id: bill.id })
    }
  })

  it('reaches the inbox once, naming nothing on a locked screen', async () => {
    const id = await charge('2026-11-12', 'ACME POWER COMPANY', POWER)
    await refreshInbox(ctx)
    await refreshInbox(ctx)
    const { rows } = await ctx.db.query(
      `SELECT subject, title FROM notifications WHERE kind = 'new_bill'`,
    )
    expect(rows).toEqual([{ subject: `charge:${id}`, title: 'A new bill?' }])
  })
})

describe('the bill a transaction pays', () => {
  it('is found for a bill an assistant added, and is none for money in or an unknown one', async () => {
    const ctx = await createTestContext()
    const { call } = actionCaller(() => ctx)
    await resetData(ctx.db)
    const { accountId } = await everyday(ctx.db)
    const line = { date: '2026-11-12', name: 'ACME POWER COMPANY' }
    const paid = await insertBankTransaction(ctx.db, accountId, { ...line, amountCents: 12_000 })
    const back = await insertBankTransaction(ctx.db, accountId, { ...line, amountCents: -500 })
    const { rows } = await ctx.db.query<{ id: string }>(
      `INSERT INTO bills (name, amount_cents, cadence, anchor_date, match_pattern, reads)
       VALUES ('Power', 12000, 'month', '2026-12-12', 'acme power', 'shown_name') RETURNING id`,
    )
    expect(await call('bill_of_transaction', { id: paid })).toEqual({
      ...{ id: rows[0]!.id, name: 'Power' },
    })
    expect(await call('bill_of_transaction', { id: back })).toBeNull()
    expect(await call('bill_of_transaction', { id: rows[0]!.id })).toBeNull()
    await ctx.db.end()
  })
})
