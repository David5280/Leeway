// The cash already in checking that the paycheck split plans with the
// paycheck (playbook/carried.ts): checking's cash less the new paycheck once
// it posts, and as first planned when the split is planned again. Every name
// and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { readCarriedCash } from '../src/domain/playbook/carried.js'
import { keepSplit, readKept } from '../src/domain/playbook/keptPlans.js'
import { SPLIT_VERSION, type PaycheckSplit } from '../src/domain/playbook/split.js'
import { getSettings } from '../src/domain/settings.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CHOICE } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: Awaited<ReturnType<typeof createTestContext>>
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
})

// BIWEEKLY's last payday, Nov 13, opens the pay period running on Nov 17.
const PERIOD = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }
const carried = async () =>
  readCarriedCash(ctx.db, await getSettings(ctx.db), '2026-11-17', PERIOD.periodStart)

const checking = (balanceCents: number) =>
  insertBankAccount(ctx.db, { subtype: 'checking', balanceCents })

describe('readCarriedCash', () => {
  it('takes off the paycheck that posted to checking this pay period', async () => {
    const { accountId } = await checking(300_000)
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    expect(await carried()).toBe(90_000)
  })

  it('takes nothing off for a paycheck still pending, which the balance leaves out', async () => {
    const { accountId } = await checking(90_000)
    await insertPaychecks(ctx.db, accountId, BIWEEKLY.slice(0, -1), 210_000)
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-13',
      name: 'ACME CORP PAYROLL',
      amountCents: -210_000,
      pending: true,
      primary: 'INCOME',
    })
    // The bank's available balance counts the pending paycheck; the balance does not.
    await ctx.db.query('UPDATE accounts SET available_cents = 300000 WHERE id = $1', [accountId])
    expect(await carried()).toBe(90_000)
  })

  it('takes off only what the paycheck paid into checking', async () => {
    const { accountId: savings } = await insertBankAccount(ctx.db, {
      subtype: 'savings',
      balanceCents: 500_000,
    })
    await insertPaychecks(ctx.db, savings, BIWEEKLY, 210_000)
    await checking(50_000)
    expect(await carried()).toBe(50_000)
  })

  it('is below zero when checking is overdrawn, so the paycheck covers that first', async () => {
    await checking(-20_000)
    expect(await carried()).toBe(-20_000)
  })

  it('carries nothing without checking', async () => {
    expect(await carried()).toBe(0)
  })
})

/** A split kept for the pay period, with a bill the plan no longer has, so it no longer stands. */
const stale = (fields: Partial<PaycheckSplit>): PaycheckSplit => ({
  version: SPLIT_VERSION,
  ...CHOICE,
  paycheckCents: 210_000,
  carriedCents: 12_345,
  shortCents: 0,
  funCategoryIds: [],
  lines: [
    {
      kind: 'bill',
      label: 'Gone Bill',
      amountCents: 5_000,
      reason: '',
      accountId: null,
      goalId: null,
      dueDate: '2026-11-20',
      minimumCents: 0,
      interestSavedCents: 0,
      interestCents: 0,
    },
  ],
  ...fields,
})

/** $3,000 in checking, $2,100 of it this pay period's paycheck, and enough spending to plan from. */
async function paidChecking(): Promise<void> {
  const { accountId } = await checking(300_000)
  await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
  for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
    await insertBankTransaction(ctx.db, accountId, {
      date,
      name: 'ACME STORE',
      amountCents: 50_000,
    })
  }
}

describe('the split planned again in its pay period', () => {
  it('keeps the cash carried in as first planned', async () => {
    await paidChecking()
    await keepSplit(ctx.db, PERIOD, stale({}))
    const { split } = await call('get_payday_playbook')
    expect(split?.carriedCents).toBe(12_345)
  })

  it('reads the cash carried in afresh over a split kept in an older shape', async () => {
    await paidChecking()
    await keepSplit(ctx.db, PERIOD, stale({ version: SPLIT_VERSION - 1 }))
    const { split } = await call('get_payday_playbook')
    expect(split?.carriedCents).toBe(90_000)
  })

  it('reads a split kept before cash carried in was planned as carrying none', async () => {
    const { carriedCents: _none, ...older } = stale({ version: SPLIT_VERSION - 1 })
    await keepSplit(ctx.db, PERIOD, older as PaycheckSplit)
    expect((await readKept(ctx.db, PERIOD.periodStart))?.split.carriedCents).toBe(0)
  })
})
