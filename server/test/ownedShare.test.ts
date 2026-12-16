// A home or vehicle owned with someone else (domain/ownedShare.ts): the owner
// enters their share once, and net worth, equity, the owned list's totals and
// the accounts summary all count that share of its value and of the loan tied
// to it, to the cent.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { yourShare } from '../src/domain/accountSharing.js'
import { actionCaller } from './actionCaller.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

// The test clock reads 2026-11-19 at noon in Denver.
let ctx: Awaited<ReturnType<typeof createTestContext>>
const { call, callError } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext({ now: new Date('2026-11-19T19:00:00Z') })
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  await ctx.db.query(`UPDATE settings SET data = '{"timeZone": "America/Denver"}'`)
})

/** A $400,000 house owned a quarter each way but three, with a $200,000 mortgage against it. */
async function quarterOfAHouse() {
  const mortgage = await call('add_owned_or_owed', {
    kind: 'loan',
    name: 'Mortgage',
    amountCents: 20_000_000,
    aprPercent: 6,
    monthlyPaymentCents: 150_000,
  })
  const home = await call('add_owned_or_owed', {
    kind: 'home',
    name: 'House',
    amountCents: 40_000_000,
    loanId: mortgage.id,
    ownedPercent: 25,
  })
  return { mortgage, home }
}

describe('yourShare', () => {
  it('keeps all of a balance at 100% and rounds a share to the cent', () => {
    expect(yourShare(12_345, 100)).toBe(12_345)
    expect(yourShare(40_000_000, 25)).toBe(10_000_000)
    // A third of 100 cents is 33.33, kept to the nearest cent.
    expect(yourShare(100, 33)).toBe(33)
    expect(yourShare(-1_001, 50)).toBe(-500)
  })
})

describe('a home owned with someone else', () => {
  it('keeps the whole value and counts the owner share of it and of its loan', async () => {
    const { home } = await quarterOfAHouse()
    expect(home).toMatchObject({
      amountCents: 40_000_000,
      ownedPercent: 25,
      yoursCents: 10_000_000,
      // A quarter of the house less a quarter of the mortgage: $100,000 less $50,000.
      equityCents: 5_000_000,
    })
    const list = await call('list_owned_and_owed')
    expect(list.owed[0]).toMatchObject({
      amountCents: 20_000_000,
      ownedPercent: 25,
      yoursCents: 5_000_000,
    })
    expect(list).toMatchObject({ ownedCents: 10_000_000, owedCents: 5_000_000 })
  })

  it('gives net worth and the accounts summary the same share', async () => {
    await insertBankAccount(ctx.db, { balanceCents: 300_000 })
    const { home, mortgage } = await quarterOfAHouse()
    // Yesterday's balances as recorded, whole: the history applies the share itself.
    for (const [id, cents] of [
      [home.id, 40_000_000],
      [mortgage.id, 20_000_000],
    ] as const) {
      await ctx.db.query(
        `INSERT INTO balance_history (account_id, day, balance_cents) VALUES ($1, '2026-11-18', $2)
         ON CONFLICT (account_id, day) DO UPDATE SET balance_cents = excluded.balance_cents`,
        [id, cents],
      )
    }
    const worth = await call('get_net_worth', { days: 30 })
    expect(worth).toMatchObject({
      assetsCents: 300_000 + 10_000_000,
      liabilitiesCents: 5_000_000,
      netWorthCents: 300_000 + 5_000_000,
    })
    // The history counts the same share: a quarter of the house less a quarter of its loan.
    expect(worth.history.at(-1)).toMatchObject({
      assetsCents: 10_000_000,
      liabilitiesCents: 5_000_000,
    })
    const summary = await call('summarize_accounts', {})
    expect(summary.balances.netCents).toBe(worth.netWorthCents)
  })

  it('counts the whole again once the share goes back to 100%', async () => {
    const { home } = await quarterOfAHouse()
    const whole = await call('update_owned_or_owed', { id: home.id, ownedPercent: 100 })
    expect(whole).toMatchObject({ yoursCents: 40_000_000, equityCents: 20_000_000 })
    expect((await call('get_net_worth', { days: 30 })).netWorthCents).toBe(20_000_000)
  })

  it('lets a loan untied from the home count in full again', async () => {
    const { home } = await quarterOfAHouse()
    await call('update_owned_or_owed', { id: home.id, loanId: null })
    const list = await call('list_owned_and_owed')
    expect(list).toMatchObject({ ownedCents: 10_000_000, owedCents: 20_000_000 })
  })
})

describe('what a share may be', () => {
  it('is a whole percent from 1 to 100, on a home or vehicle only', async () => {
    const car = { kind: 'vehicle' as const, name: 'Car', amountCents: 2_000_000 }
    expect((await call('add_owned_or_owed', { ...car, ownedPercent: 50 })).yoursCents).toBe(
      1_000_000,
    )
    for (const ownedPercent of [0, 101, 12.5]) {
      expect(await callError('add_owned_or_owed', { ...car, ownedPercent })).toMatchObject({
        code: 'invalid_input',
      })
    }
    const loan = { kind: 'loan' as const, name: 'Loan', amountCents: 100_000, ownedPercent: 50 }
    expect(await callError('add_owned_or_owed', loan)).toMatchObject({
      message: 'Only a home or a vehicle can be owned in part',
    })
    // 100% is every item's share, so saying so is never refused.
    expect(await call('add_owned_or_owed', { ...loan, ownedPercent: 100 })).toMatchObject({
      ownedPercent: 100,
    })
  })
})
