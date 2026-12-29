// A paycheck plan made again partway through its pay period, as when a bill is
// added: it counts what was already sent, so it never asks for the same money
// twice, and the plan, safe to spend and Horizon's moves say one thing. The
// same goes for a bill due on payday itself, which the next paycheck pays.
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { lastDayDue } from '../src/domain/cashFlow.js'
import { onCardsCents } from '../src/domain/onCards.js'
import { alreadySent, withSent } from '../src/domain/playbook/alreadySent.js'
import { keepPaycheckPlan } from '../src/domain/playbook/keepPlan.js'
import { keepSplit, readKept } from '../src/domain/playbook/keptPlans.js'
import { ALREADY_PAID } from '../src/domain/playbook/splitCards.js'
import { getSettings } from '../src/domain/settings.js'
import { CARD_PAYMENT_CODE } from '../src/domain/transfers.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads Tue, Nov 17, 2026, in the pay period from Nov 13 to Nov 26.
const TODAY = '2026-11-17'
const PERIOD = { periodStart: '2026-11-13', nextPayday: '2026-11-27' }
let ctx: Awaited<ReturnType<typeof createTestContext>>
const { call } = actionCaller(() => ctx)
let checking: string

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  const account = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 300_000 })
  checking = account.accountId
  await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
  for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
    await insertBankTransaction(ctx.db, checking, { date, name: 'ACME STORE', amountCents: 50_000 })
  }
  await call('create_category', { name: 'Groceries', budgetCents: 80_000, isEssential: true })
})

/** A card carrying its last statement at 24.99%, with nothing due before the next payday. */
async function insertCard(name: string, owedCents: number): Promise<string> {
  const { accountId } = await insertBankAccount(ctx.db, {
    name,
    type: 'credit',
    balanceCents: owedCents,
  })
  await ctx.db.query(
    `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
       last_statement_balance_cents, last_statement_date, interest_charged_cents, apr_bps)
     VALUES ($1, 'credit', '2026-12-10', 0, $2, '2026-11-10', 1500, 2499)`,
    [accountId, owedCents],
  )
  return accountId
}

/** A payment from checking to a card, on both sides, with both balances after it. */
async function pay(card: string, cents: number) {
  const code = { primary: 'LOAN_PAYMENTS', detailed: CARD_PAYMENT_CODE, date: TODAY }
  await insertBankTransaction(ctx.db, checking, { ...code, name: 'TO CARD', amountCents: cents })
  await insertBankTransaction(ctx.db, card, { ...code, name: 'THANK YOU', amountCents: -cents })
  await ctx.db.query('UPDATE accounts SET balance_cents = balance_cents - $2 WHERE id = ANY($1)', [
    [checking, card],
    cents,
  ])
}

const keep = async () => keepPaycheckPlan(ctx.db, await getSettings(ctx.db), TODAY, ctx.now())
const split = async () => (await call('get_payday_playbook')).split!
const total = (lines: { amountCents: number }[]) =>
  lines.reduce((sum, line) => sum + line.amountCents, 0)
const addBill = (name: string, amountCents: number, anchorDate: string) =>
  call('create_bill', { name, amountCents, cadence: 'month', anchorDate })

/** What the plan, safe to spend and Horizon each say is still to send, and still to spend. */
async function told() {
  const { lines } = await split()
  const flow = await call('get_cash_flow')
  const { now } = await call('get_horizon')
  const left = (kinds: string[]) =>
    lines
      .filter((line) => kinds.includes(line.kind))
      .reduce((sum, line) => sum + line.amountCents - line.doneCents, 0)
  return {
    toSend: {
      plan: left(['debt', 'emergency_fund', 'goal', 'savings']),
      safeToSpend: flow.planHeldCents,
      horizon: total(now.moves),
    },
    toSpend: {
      plan: left(['essentials', 'fun']),
      safeToSpend: flow.safeCents,
      horizon: flow.cashCents - flow.billsDueCents - onCardsCents(flow) - total(now.moves),
    },
  }
}
const same = (cents: number) => ({ plan: cents, safeToSpend: cents, horizon: cents })

describe('a plan made again once its cards are paid', () => {
  it('asks for no more than checking holds, the same on every screen', async () => {
    const card = await insertCard('Acme Card', 900_000)
    expect(await keep()).toBe(true)
    const before = await split()
    const { amountCents: asked } = before.lines.find((line) => line.accountId === card)!
    await pay(card, asked)
    const paid = await told()
    expect(paid.toSend).toEqual(same(paid.toSend.plan))

    await addBill('Power', 12_000, '2026-11-20')
    expect(await keep()).toBe(true)
    const again = await split()
    const line = again.lines.find((one) => one.accountId === card)!
    expect(line).toMatchObject({ amountCents: asked, doneCents: asked, done: true })
    expect(line.reason).toBe(ALREADY_PAID)
    // Every dollar the paycheck landed on still has one job, the bill among them.
    expect(total(again.lines)).toBe(again.paycheckCents + again.carriedCents)
    expect(total(again.lines)).toBe(total(before.lines))
    const after = await told()
    expect(after.toSend).toEqual(same(after.toSend.plan))
    expect(after.toSpend).toEqual(same(after.toSpend.plan))
    expect(after.toSend.plan + after.toSpend.plan).toBe(
      paid.toSend.plan + paid.toSpend.plan - 12_000,
    )
    // Once kept it holds still.
    expect(await keep()).toBe(false)
  })

  it('makes a plan kept from the day it was made again, with what was sent before', async () => {
    const card = await insertCard('Acme Card', 900_000)
    await keep()
    await pay(card, 20_000)
    const kept = (await readKept(ctx.db, PERIOD.periodStart))!.split
    await keepSplit(ctx.db, PERIOD, { ...kept, plannedOn: TODAY })
    expect(await keep()).toBe(true)
    const { plannedOn, debts } = (await readKept(ctx.db, PERIOD.periodStart))!.split
    expect(plannedOn).toBeUndefined()
    expect(debts).toEqual([expect.objectContaining({ accountId: card, sentCents: 20_000 })])
  })

  it('counts a card paid before the first plan, on top of the cash that is left', async () => {
    const card = await insertCard('Acme Card', 900_000)
    await pay(card, 30_000)
    const { carriedCents, paycheckCents, lines } = await split()
    // $3,000 when the paycheck landed, $2,100 of it the paycheck.
    expect({ carriedCents, paycheckCents }).toEqual({
      carriedCents: 90_000,
      paycheckCents: 210_000,
    })
    expect(total(lines)).toBe(300_000)
    const { doneCents } = lines.find((line) => line.accountId === card)!
    expect(doneCents).toBe(30_000)
  })

  it('counts what was saved, and a card paid off, which owes nothing now', async () => {
    const card = await insertCard('Acme Card', 30_000)
    const { accountId: savings } = await insertBankAccount(ctx.db, { subtype: 'savings' })
    await pay(card, 30_000)
    await insertBankTransaction(ctx.db, savings, {
      date: TODAY,
      name: 'FROM CHECKING',
      amountCents: -10_000,
      primary: 'TRANSFER_IN',
    })
    const sent = await alreadySent(ctx.db, await getSettings(ctx.db), PERIOD, TODAY)
    expect(sent).toMatchObject({ cards: [{ card: { id: card }, cents: 30_000 }] })
    expect(sent.savedCents).toBe(10_000)
    const { lines, cards } = {
      ...(await split()),
      cards: (await call('get_payday_playbook')).cards,
    }
    expect(lines.find((line) => line.accountId === card)).toMatchObject({
      amountCents: 30_000,
      done: true,
    })
    expect(cards).toEqual([expect.objectContaining({ owedCents: 30_000, leftCents: 0 })])
    const saving = lines.filter((line) => ['emergency_fund', 'savings'].includes(line.kind))
    expect(saving.reduce((sum, line) => sum + line.doneCents, 0)).toBe(10_000)
  })

  it('leaves a card nothing was sent to as it is', () => {
    expect(withSent([CARD], { cards: [] })).toEqual([CARD])
  })
})

describe('a bill that goes on a card before payday', () => {
  it('has its line and is out of what is safe to spend, the same before and after its charge', async () => {
    const card = await insertCard('Acme Card', 900_000)
    await keep()
    const without = await told()
    await ctx.db.query(
      `INSERT INTO bills (name, amount_cents, cadence, anchor_date, match_pattern, account_id)
       VALUES ('Insurance', 12000, 'month', '2026-11-20', 'insurance', $1)`,
      [card],
    )
    expect(await keep()).toBe(true)
    const line = async () => (await split()).lines.find(({ label }) => label === 'Insurance')
    expect(await line()).toMatchObject({ kind: 'bill', amountCents: 12_000, done: false })
    const planned = await told()
    expect(planned.toSend).toEqual(same(planned.toSend.plan))
    expect(planned.toSpend).toEqual(same(planned.toSpend.plan))
    // Every dollar still has one job: the bill's came out of what was left to send or spend.
    const freeIn = ({ toSend, toSpend }: typeof planned) => toSend.plan + toSpend.plan
    expect(freeIn(planned)).toBe(freeIn(without) - 12_000)

    await insertBankTransaction(ctx.db, card, {
      date: TODAY,
      name: 'ACME INSURANCE',
      amountCents: 12_000,
    })
    await ctx.db.query('UPDATE accounts SET balance_cents = balance_cents + 12000 WHERE id = $1', [
      card,
    ])
    expect(await line()).toMatchObject({ done: true })
    expect(await told()).toEqual(planned)
  })
})

describe('a bill due on payday itself', () => {
  it("is the next paycheck's on every screen, not safe to spend's", async () => {
    await insertCard('Acme Card', 900_000)
    await keep()
    const before = await told()
    await addBill('Car', 40_000, '2026-11-27')
    expect((await call('get_cash_flow')).billsDue).toEqual([])
    expect((await split()).lines.filter((line) => line.kind === 'bill')).toEqual([])
    const after = await told()
    expect(after.toSpend).toEqual(before.toSpend)
    expect(after.toSpend).toEqual(same(after.toSpend.plan))
  })

  it('counts while that paycheck, expected today, may not be in yet', () => {
    const payday = { date: TODAY, source: 'detected_income' as const }
    expect(lastDayDue(TODAY, payday)).toBe(TODAY)
    expect(lastDayDue('2026-11-16', payday)).toBe('2026-11-16')
    expect(lastDayDue('2026-11-10', payday)).toBe('2026-11-16')
  })

  it('is due the day before one, so it comes out of this paycheck', async () => {
    await addBill('Car', 40_000, '2026-11-26')
    expect((await call('get_cash_flow')).billsDue).toEqual([
      expect.objectContaining({ name: 'Car', amountCents: 40_000 }),
    ])
  })
})
