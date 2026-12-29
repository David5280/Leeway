// A bill charged to a credit card leaves checking as the card's payment, so
// safe to spend and the weeks ahead count it once, there (cardBills.ts).
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getForecast } from '../src/domain/calendar/forecast.js'
import { billsFromCash, billsOnCards } from '../src/domain/cardBills.js'
import { getCashFlow } from '../src/domain/cashFlow.js'
import { getSettings } from '../src/domain/settings.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const NOW = new Date('2026-11-17T18:00:00Z')
const TODAY = '2026-11-17'

describe('billsFromCash', () => {
  const accounts = [
    { id: 'checking', kind: 'checking' as const },
    { id: 'card', kind: 'credit_card' as const },
  ]

  it('leaves out bills last paid with a card and keeps the rest', () => {
    const bills = [
      { name: 'Rent', accountId: 'checking' },
      { name: 'Streaming', accountId: 'card' },
      { name: 'Water', accountId: null },
      { name: 'Gym', accountId: 'closed account' },
    ]
    expect(billsFromCash(bills, accounts).map((bill) => bill.name)).toEqual([
      'Rent',
      'Water',
      'Gym',
    ])
    // The rest ride on the card: each bill lands in exactly one of the two.
    expect(billsOnCards(bills, accounts).map((bill) => bill.name)).toEqual(['Streaming'])
  })
})

describe('bills charged to a card', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>

  beforeAll(async () => {
    ctx = await createTestContext({ now: NOW })
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    const checking = await insertBankAccount(ctx.db, {
      subtype: 'checking',
      balanceCents: 100_000,
    })
    // Hidden still charges: the bill stays on the card either way.
    const card = await insertBankAccount(ctx.db, { name: 'Card', type: 'credit', hidden: true })
    const bill = (name: string, amountCents: number, accountId: string) =>
      ctx.db.query(
        `INSERT INTO bills (name, amount_cents, cadence, anchor_date, account_id, match_pattern)
         VALUES ($1, $2, 'month', '2026-11-20', $3, lower($1))`,
        [name, amountCents, accountId],
      )
    await bill('Rent', 50_000, checking.accountId)
    await bill('Streaming', 1_599, card.accountId)
  })

  it('holds an autopay bill just due until its payment shows', async () => {
    const { rows } = await ctx.db.query<{ id: string; checking: string }>(
      `UPDATE bills SET autopay = true, anchor_date = '2026-11-16', created_at = '2026-11-01'
       WHERE name = 'Rent' RETURNING id, account_id AS checking`,
    )
    const flow = async () => getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)
    expect((await flow()).billsDue).toMatchObject([
      { name: 'Rent', dueDate: '2026-11-16', amountCents: 50_000, overdue: false },
    ])
    await insertBankTransaction(ctx.db, rows[0]!.checking, {
      ...{ date: '2026-11-17', name: 'RENT', amountCents: 50_000 },
    })
    expect((await flow()).billsDue).toEqual([])
  })

  /** Shows the card again, owed the charge the last test puts on it. */
  const countCard = async (): Promise<string> => {
    const { rows } = await ctx.db.query<{ id: string }>(
      `UPDATE accounts SET hidden = false, subtype = 'credit card', balance_cents = 1599
       WHERE type = 'credit' RETURNING id`,
    )
    return rows[0]!.id
  }

  const flowNow = async () => getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)

  it('counts only the bills paid from checking as leaving it, and takes both out of safe to spend', async () => {
    await countCard()
    const flow = await flowNow()
    expect(flow.billsDue.map((bill) => bill.name)).toEqual(['Rent'])
    expect(flow.billsDueCents).toBe(50_000)
    expect(flow.cardBills).toEqual([
      expect.objectContaining({
        name: 'Streaming',
        dueDate: '2026-11-20',
        amountCents: 1_599,
        cardName: 'Test Card',
      }),
    ])
    expect(flow.safeCents).toBe(100_000 - 50_000 - 1_599)
  })

  it('leaves a hidden card out of safe to spend, bill and charges alike', async () => {
    const flow = await flowNow()
    expect(flow.cardBills).toEqual([])
    expect(flow.safeCents).toBe(100_000 - 50_000)
  })

  it('leaves what is safe to spend where it was once the card is charged', async () => {
    const cardId = await countCard()
    const before = await flowNow()
    // The charge posts a few days early, and the bill reads as paid.
    await insertBankTransaction(ctx.db, cardId, {
      date: TODAY,
      name: 'STREAMING CO',
      amountCents: 1_599,
      primary: 'ENTERTAINMENT',
    })
    const after = await flowNow()
    expect(after.cardBills).toEqual([])
    expect(after.cardChargesCents).toBe(1_599)
    expect(after.safeCents).toBe(before.safeCents)
  })

  it('leaves them out of the weeks ahead', async () => {
    const forecast = await getForecast(ctx.db, await getSettings(ctx.db), TODAY)
    const names = forecast.weeks
      .flatMap((week) => week.items)
      .map((item) => ('name' in item ? item.name : null))
    expect(names).toContain('Rent')
    expect(names).not.toContain('Streaming')
  })

  it('lists them under the card they ride on, every due date in the weeks ahead', async () => {
    const forecast = await getForecast(ctx.db, await getSettings(ctx.db), TODAY)
    expect(forecast.onCards).toEqual([
      expect.objectContaining({
        date: '2026-11-20',
        name: 'Streaming',
        amountCents: 1_599,
        cardName: 'Test Card',
      }),
      expect.objectContaining({ date: '2026-12-20', name: 'Streaming', cardName: 'Test Card' }),
    ])
    const week = forecast.weeks.find((one) => one.start <= '2026-11-20' && one.end >= '2026-11-20')
    // Never in a week's bills, which count only what leaves checking.
    expect(week?.billsCents).toBe(50_000)
  })
})
