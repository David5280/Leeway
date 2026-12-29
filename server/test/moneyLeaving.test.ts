// Money that has landed in one account while another still holds it
// (moneyLeaving.ts), as net worth and the list of accounts count it. Every
// amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { NetWorth } from '../src/domain/netWorth.js'
import type { AccountToAdd } from '../src/domain/moneyLeaving.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const PAYMENT = 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'

describe('money on its way between two accounts', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  let checking: string
  let card: string
  const { call } = actionCaller(() => ctx)
  beforeAll(async () => {
    ctx = await createTestContext({ now: new Date('2026-11-17T18:00:00Z') })
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    checking = (await insertBankAccount(ctx.db, { balanceCents: 500_000 })).accountId
    card = (await insertBankAccount(ctx.db, { type: 'credit', balanceCents: 100_000 })).accountId
    // Recorded before the payment, then on the day it reached the card.
    await ctx.db.query('DELETE FROM balance_history')
    await ctx.db.query(
      `INSERT INTO balance_history (account_id, day, balance_cents)
       VALUES ($1, '2026-11-15', 500000), ($2, '2026-11-15', 300000), ($2, '2026-11-17', 100000)`,
      [checking, card],
    )
  })

  /** What the bank says can be spent from checking. */
  const available = (cents: number) =>
    ctx.db.query('UPDATE accounts SET available_cents = $2 WHERE id = $1', [checking, cents])
  /** A payment of this much, each side pending or posted. */
  async function pay(amountCents: number, side: { out: boolean; arrived: boolean }) {
    const shared = { date: '2026-11-16', name: 'CARD PAYMENT', detailed: PAYMENT }
    const out = { ...shared, amountCents, pending: side.out }
    await insertBankTransaction(ctx.db, checking, out)
    const arrived = { ...shared, amountCents: -amountCents, pending: side.arrived }
    await insertBankTransaction(ctx.db, card, arrived)
  }
  const worth = () => call('get_net_worth') as Promise<NetWorth>
  const leaving = async () => {
    const accounts = (await call('list_accounts')) as AccountToAdd[]
    return accounts.find((one) => one.id === checking)!.leavingCents
  }

  it('counts a payment the card already shows once, today and at the end of the history', async () => {
    await pay(200_000, { out: true, arrived: false })
    await available(300_000)
    expect(await leaving()).toBe(200_000)
    const { assetsCents, liabilitiesCents, netWorthCents, history } = await worth()
    expect({ assetsCents, liabilitiesCents, netWorthCents }).toEqual({
      ...{ assetsCents: 300_000, liabilitiesCents: 100_000, netWorthCents: 200_000 },
    })
    // Paying a card moves net worth nowhere.
    expect(history.map((one) => one.netWorthCents)).toEqual([200_000, 200_000])
  })

  it('adds up two payments leaving at once', async () => {
    await pay(120_000, { out: true, arrived: false })
    await pay(80_000, { out: true, arrived: false })
    await available(300_000)
    expect(await leaving()).toBe(200_000)
  })

  it('leaves the balance alone once it posts, or while neither side has', async () => {
    await available(300_000)
    await pay(200_000, { out: false, arrived: false })
    await pay(150_000, { out: true, arrived: true })
    expect(await leaving()).toBe(0)
    expect((await worth()).netWorthCents).toBe(400_000)
  })

  it('leaves alone a pending charge that reached no other account', async () => {
    const shop = { date: '2026-11-16', name: 'SHOP', amountCents: 5_000, pending: true }
    await insertBankTransaction(ctx.db, checking, shop)
    await available(495_000)
    expect(await leaving()).toBe(0)
  })

  it('leaves a balance alone that the bank has already taken the payment out of', async () => {
    await pay(200_000, { out: true, arrived: false })
    // Nothing held, then less held than the payment.
    await available(500_000)
    expect(await leaving()).toBe(0)
    await available(450_000)
    expect(await leaving()).toBe(0)
    expect((await worth()).netWorthCents).toBe(400_000)
  })
})
