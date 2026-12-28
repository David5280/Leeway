// Card payments that left checking before the card lists them, so the paycheck
// plan never holds the same money twice. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  matchToPlan,
  paymentsOnTheWay,
  type CardPayment,
} from '../src/domain/liabilities/onTheWay.js'
import { keepPaycheckPlan } from '../src/domain/playbook/keepPlan.js'
import { keepSplit, readKept } from '../src/domain/playbook/keptPlans.js'
import { getSettings } from '../src/domain/settings.js'
import { CARD_PAYMENT_CODE } from '../src/domain/transfers.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads Tue, Nov 17, 2026; pay came on Nov 13 and comes on Nov 27.
const TODAY = '2026-11-17'
const PERIOD_START = '2026-11-13'

const paying = (accountId: string, cents: number): CardPayment => ({
  accountId,
  cents,
  date: TODAY,
})

describe('matchToPlan', () => {
  const [red, blue, green] = [paying('red', 40_100), paying('blue', 25_300), paying('green', 9_900)]

  it.each([
    ['one step', [40_100], [], [red, blue], [red]],
    ['two steps held together', [65_400], [], [red, blue, green], [red, blue]],
    ['a step held with a payment the bank named', [35_200], [green], [red, blue], [blue]],
    ['a payment the bank named, alone', [9_900], [green], [red, blue], []],
    ['one amount after another, each step once', [40_100, 40_100], [], [red, blue], [red]],
    ['an amount no steps come to', [40_000], [], [red, blue], []],
    ['nothing gone, or more available than there is', [0, -500], [], [red], []],
    ['no plan', [40_100], [], [], []],
  ])('tells %s', (_case, gone, named, planned, expected) => {
    expect(matchToPlan(gone, named, planned)).toEqual(expected)
  })

  it('says nothing of an amount that fits two sets of cards', () => {
    const twin = paying('twin', 40_100)
    expect(matchToPlan([40_100], [], [red, twin])).toEqual([])
    // Both together fit one way only.
    expect(matchToPlan([80_200], [], [red, twin])).toEqual([red, twin])
  })
})

describe('payments on their way', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  let checking: string
  let red: string
  let blue: string

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })

  /** A card with a statement from before payday, its minimum due after the next one. */
  async function insertCard(name: string, owedCents: number): Promise<string> {
    const { accountId } = await insertBankAccount(ctx.db, {
      name,
      type: 'credit',
      balanceCents: owedCents,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
         last_statement_balance_cents, last_statement_date, interest_charged_cents, apr_bps)
       VALUES ($1, 'credit', '2026-12-10', 4000, $2, '2026-11-10', 1500, 2499)`,
      [accountId, owedCents],
    )
    return accountId
  }

  /** Keeps the plan the app makes, with these two amounts for the cards. */
  async function keepWith(redCents: number, blueCents: number) {
    await keepPaycheckPlan(ctx.db, await getSettings(ctx.db), TODAY, ctx.now())
    const { split, nextPayday } = (await readKept(ctx.db, PERIOD_START))!
    const amounts = new Map([
      [red, redCents],
      [blue, blueCents],
    ])
    const lines = split.lines
      .filter((line) => ['essentials', 'fun', 'debt'].includes(line.kind))
      .map((line) => ({ ...line, amountCents: amounts.get(line.accountId ?? '') ?? 10_000 }))
    await keepSplit(
      ctx.db,
      { periodStart: PERIOD_START, nextPayday },
      { ...split, plannedOn: PERIOD_START, lines },
    )
  }

  /** What checking's bank says is left to use of the $3,000 in it. */
  const setAvailable = (cents: number) =>
    ctx.db.query('UPDATE accounts SET available_cents = $2 WHERE id = $1', [checking, cents])

  const nameLastPayment = (card: string, cents: number, date = TODAY) =>
    ctx.db.query(
      `UPDATE account_liabilities SET last_payment_cents = $2, last_payment_date = $3
       WHERE account_id = $1`,
      [card, cents, date],
    )

  /** The payment as the card lists it, once the bank sends it. */
  const listOnCard = (card: string, cents: number) =>
    insertBankTransaction(ctx.db, card, {
      date: TODAY,
      name: 'PAYMENT THANK YOU',
      amountCents: -cents,
      primary: 'LOAN_PAYMENTS',
      detailed: CARD_PAYMENT_CODE,
      pending: true,
    })

  /** The payment as checking lists it. */
  const listOnChecking = (cents: number, pending = true) =>
    insertBankTransaction(ctx.db, checking, {
      date: TODAY,
      name: 'PAYMENT TO CARD',
      amountCents: cents,
      primary: 'LOAN_PAYMENTS',
      detailed: CARD_PAYMENT_CODE,
      pending,
    })

  const found = async () =>
    Object.fromEntries((await paymentsOnTheWay(ctx.db, TODAY)).map((p) => [p.accountId, p.cents]))

  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
    const account = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 300_000 })
    checking = account.accountId
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, {
        date,
        name: 'ACME STORE',
        amountCents: 50_000,
      })
    }
    red = await insertCard('Red Card', 250_000)
    blue = await insertCard('Blue Card', 180_000)
    await keepWith(60_100, 45_300)
  })

  it('finds none before anything is paid', async () => {
    await setAvailable(300_000)
    expect(await found()).toEqual({})
  })

  it('takes both payments out of safe to spend once, though neither is listed yet', async () => {
    await setAvailable(300_000)
    const before = await call('get_cash_flow')
    expect(before.planHeldCents).toBe(105_400)

    // The bank takes both out of what is available, and names only one of them.
    await setAvailable(300_000 - 105_400)
    await nameLastPayment(red, 60_100)
    expect(await found()).toEqual({ [red]: 60_100, [blue]: 45_300 })
    const paid = await call('get_cash_flow')
    expect(paid).toMatchObject({ planHeld: [], cashCents: before.cashCents - 105_400 })
    expect(paid.safeCents).toBe(before.safeCents)

    const steps = (await call('get_payday_playbook')).split!.lines.filter((l) => l.kind === 'debt')
    expect(steps.map((line) => line.done)).toEqual([true, true])
    // Home has no card payment left to ask for.
    const { now } = await call('get_horizon')
    expect(now.moves.filter((move) => move.mustCents > 0)).toEqual([])

    // Listing them changes none of it, whichever side the bank lists first.
    await listOnChecking(60_100)
    await listOnCard(blue, 45_300)
    expect(await call('get_cash_flow')).toMatchObject({ planHeld: [], safeCents: before.safeCents })
    await listOnCard(red, 60_100)
    await listOnChecking(45_300)
    expect(await found()).toEqual({})
    expect(await call('get_cash_flow')).toMatchObject({ planHeld: [], safeCents: before.safeCents })
  })

  it('counts a payment the bank named whatever its amount', async () => {
    await nameLastPayment(red, 20_000)
    expect(await found()).toEqual({ [red]: 20_000 })
    const { planHeld } = await call('get_cash_flow')
    expect(planHeld.find((hold) => hold.accountId === red)!.amountCents).toBe(40_100)
  })

  it('counts a payment checking has posted that no card shows arriving', async () => {
    await listOnChecking(45_300, false)
    expect(await found()).toEqual({ [blue]: 45_300 })
  })

  it('leaves alone money held for a pending charge, or for an amount no step asks for', async () => {
    await insertBankTransaction(ctx.db, checking, {
      date: TODAY,
      name: 'HARDWARE STORE',
      amountCents: 45_300,
      pending: true,
    })
    await setAvailable(300_000 - 45_300)
    expect(await found()).toEqual({})
    await setAvailable(300_000 - 45_300 - 12_345)
    expect(await found()).toEqual({})
  })

  it('counts only a payment newer than the statement toward it, and none the bank named long ago', async () => {
    const owedOn = async (card: string) =>
      (await call('list_bills')).cardPayments.find((due) => due.accountId === card)?.statementCents
    await nameLastPayment(red, 3_000)
    expect(await owedOn(red)).toBe(247_000)
    await nameLastPayment(red, 3_000, '2026-11-10')
    expect(await owedOn(red)).toBe(250_000)
    await nameLastPayment(red, 3_000, '2026-10-20')
    expect(await found()).toEqual({})
  })
})
