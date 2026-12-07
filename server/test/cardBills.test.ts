// A bill charged to a credit card leaves checking as the card's payment, so
// safe to spend and the weeks ahead count it once, there (cardBills.ts).
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { getForecast } from '../src/domain/calendar/forecast.js'
import { billsFromCash } from '../src/domain/cardBills.js'
import { getCashFlow } from '../src/domain/cashFlow.js'
import { getSettings } from '../src/domain/settings.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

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
        `INSERT INTO bills (name, amount_cents, cadence, anchor_date, account_id)
         VALUES ($1, $2, 'month', '2026-11-20', $3)`,
        [name, amountCents, accountId],
      )
    await bill('Rent', 50_000, checking.accountId)
    await bill('Streaming', 1_599, card.accountId)
  })

  it('holds back only the bills paid from checking in safe to spend', async () => {
    const flow = await getCashFlow(ctx.db, await getSettings(ctx.db), TODAY)
    expect(flow.billsDue.map((bill) => bill.name)).toEqual(['Rent'])
    expect(flow.billsDueCents).toBe(50_000)
  })

  it('leaves them out of the weeks ahead', async () => {
    const forecast = await getForecast(ctx.db, await getSettings(ctx.db), TODAY)
    const names = forecast.weeks
      .flatMap((week) => week.items)
      .map((item) => ('name' in item ? item.name : null))
    expect(names).toContain('Rent')
    expect(names).not.toContain('Streaming')
  })
})
