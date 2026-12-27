// What moved net worth (netWorthMoves.ts): the market or the owner, read
// through get_worth_moves. Every balance is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { NetWorth } from '../src/domain/netWorth.js'
import type { WorthMoves } from '../src/domain/netWorthMoves.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const FIRST = '2026-10-01'

describe('get_worth_moves', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  const moves = () => call('get_worth_moves') as Promise<WorthMoves | null>
  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })

  /** An account of this type that holds, or owes, one amount on a day and another now. */
  async function account(type: string, thenCents: number, nowCents: number, first = FIRST) {
    const { accountId } = await insertBankAccount(ctx.db, { type, balanceCents: nowCents })
    await ctx.db.query('DELETE FROM balance_history WHERE account_id = $1', [accountId])
    await ctx.db.query(
      `INSERT INTO balance_history (account_id, day, balance_cents)
       VALUES ($1, $2, $3), ($1, '2026-11-17', $4)`,
      [accountId, first, thenCents, nowCents],
    )
    return accountId
  }

  /** Investments whose bank lists what they hold, and so every deposit too. */
  async function invested(thenCents: number, nowCents: number, first = FIRST) {
    const accountId = await account('investment', thenCents, nowCents, first)
    await ctx.db.query(
      `INSERT INTO account_holdings (account_id, security_id, name, quantity, value_cents)
       VALUES ($1, 'fund', 'Acme Fund', 1, $2)`,
      [accountId, nowCents],
    )
    return accountId
  }

  /** A line of an investment account's activity; money in is below zero. */
  const activity = (accountId: string, date: string, kind: string, amountCents: number) =>
    ctx.db.query(
      `INSERT INTO investment_transactions (account_id, provider_id, date, name, kind, amount_cents)
       VALUES ($1, gen_random_uuid(), $2, 'Acme', $3, $4)`,
      [accountId, date, kind, amountCents],
    )

  it('tells what the market did from what the owner did, and adds up', async () => {
    const fund = await invested(1_000_000, 1_250_000)
    await activity(fund, '2026-10-20', 'contribution', -50_000)
    await activity(fund, '2026-10-21', 'dividend', -9_000)
    // The day it starts from already holds what was put in by then.
    await activity(fund, FIRST, 'contribution', -70_000)
    await account('depository', 300_000, 260_000)
    await account('credit', 100_000, 220_000)
    await account('property', 5_000_000, 5_100_000)
    expect(await moves()).toEqual({
      ...{ since: FIRST, beforeCents: 6_200_000, nowCents: 6_390_000 },
      ...{ marketCents: 200_000, addedCents: 50_000, cashCents: -40_000 },
      ...{ owedCents: -120_000, otherCents: 100_000, unseenDeposits: false },
    })
  })

  it('comes to the net worth every other screen shows', async () => {
    await invested(1_000_000, 1_250_000)
    const checking = await account('depository', 300_000, 260_000, '2026-11-01')
    // Before its first balance, the bank account is walked back through this.
    await insertBankTransaction(ctx.db, checking, {
      ...{ date: '2026-10-15', name: 'Rent', amountCents: 80_000 },
    })
    const { beforeCents, nowCents, cashCents } = (await moves())!
    expect(cashCents).toBe(-120_000)
    const worth = (await call('get_net_worth', { days: 47 })) as NetWorth
    expect(worth.history[0]).toMatchObject({ date: FIRST, netWorthCents: beforeCents })
    expect(worth.netWorthCents).toBe(nowCents)
  })

  it('counts money moved in from another company as put in, not as growth', async () => {
    const fund = await invested(1_000_000, 1_650_000)
    await activity(fund, '2026-10-20', 'transfer', -600_000)
    expect(await moves()).toMatchObject({ marketCents: 50_000, addedCents: 600_000 })
  })

  it('says when a deposit can be unseen', async () => {
    const fund = await invested(1_000_000, 1_650_000)
    await activity(fund, '2026-10-20', 'transfer', 0)
    expect(await moves()).toMatchObject({ unseenDeposits: true })
    await resetData(ctx.db)
    await account('investment', 1_000_000, 1_100_000)
    expect(await moves()).toMatchObject({ marketCents: 100_000, unseenDeposits: true })
  })

  it('looks back a year at most', async () => {
    await invested(1_000_000, 1_250_000, '2024-01-01')
    expect(await moves()).toMatchObject({ since: '2025-11-17', marketCents: 250_000 })
  })

  it('leaves out an account with no balance, and counts one with no past as still', async () => {
    await invested(1_000_000, 1_250_000)
    await insertBankAccount(ctx.db, { balanceCents: null })
    const { accountId } = await insertBankAccount(ctx.db, { balanceCents: 0 })
    await ctx.db.query('DELETE FROM balance_history WHERE account_id = $1', [accountId])
    expect(await moves()).toMatchObject({ cashCents: 0, nowCents: 1_250_000 })
  })

  it('says nothing without investments, or with only a few days of them', async () => {
    await account('depository', 300_000, 260_000)
    expect(await moves()).toBeNull()
    await invested(1_000_000, 1_250_000, '2026-11-10')
    expect(await moves()).toBeNull()
  })
})
