// The cards and loans the paycheck split pays: the debt carried from the last
// statement (never the charges since, which essentials and fun money cover),
// what is left of the statement, and a card's next minimum, with the part of
// it due within the pay period. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Account } from '../src/domain/accounts.js'
import type { BankDetails } from '../src/domain/liabilities/details.js'
import type { PaymentPlan } from '../src/domain/paymentPlans/plan.js'
import { billedSince } from '../src/domain/playbook/newStatements.js'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import {
  debtTerms,
  hasUnknownOffer,
  minimumDue,
  splitDebts,
} from '../src/domain/playbook/splitDebts.js'
import { NO_DETAILS } from './bankDetails.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The pay period runs from Nov 13 up to the next payday, Nov 27.
const START = '2026-11-13'
const PAYDAY = '2026-11-27'

type Card = Pick<Account, 'balanceCents' | 'bankDetails' | 'minimumPaymentCents' | 'paymentPlans'>

/** A card owing $1,000 with a $35 minimum due on the date given, and its bank's other details. */
const card = (dueDate: string | null, details: Partial<BankDetails> = {}): Card => ({
  balanceCents: 100_000,
  minimumPaymentCents: 3_500,
  paymentPlans: [],
  bankDetails: { ...NO_DETAILS, nextPaymentDueDate: dueDate, ...details },
})

describe('minimumDue', () => {
  const due = (account: Card, paidCents = 0) => minimumDue(account, paidCents, START, PAYDAY)
  const none = { minimumCents: 0, minimumDueCents: 0, dueDate: null }

  it('counts a minimum due within the pay period', () => {
    const whole = { minimumCents: 3_500, minimumDueCents: 3_500 }
    expect(due(card(START))).toEqual({ ...whole, dueDate: START })
    expect(due(card('2026-11-26'))).toEqual({ ...whole, dueDate: '2026-11-26' })
  })

  it('counts one missed before the period that the bank calls overdue', () => {
    expect(due(card('2026-11-05', { isOverdue: true }))).toEqual({
      minimumCents: 3_500,
      minimumDueCents: 3_500,
      dueDate: '2026-11-05',
    })
    expect(due(card('2026-11-05')).minimumDueCents).toBe(0)
  })

  it('counts an overdue minimum whatever its due date, since it is owed now', () => {
    expect(due(card('2026-12-20', { isOverdue: true }))).toEqual({
      minimumCents: 3_500,
      minimumDueCents: 3_500,
      dueDate: '2026-12-20',
    })
  })

  it('takes payments since the statement off what is left to pay', () => {
    expect(due(card('2026-11-20'), 1_000)).toEqual({
      minimumCents: 2_500,
      minimumDueCents: 2_500,
      dueDate: '2026-11-20',
    })
    expect(due(card('2026-11-20'), 100_000)).toEqual(none)
  })

  it('keeps one due on payday or later as its next minimum, not due this period', () => {
    expect(due(card(PAYDAY))).toEqual({ minimumCents: 3_500, minimumDueCents: 0, dueDate: PAYDAY })
  })

  it('leaves out one with no date or minimum, and a loan', () => {
    expect(due(card(null))).toEqual(none)
    expect(due({ ...card('2026-11-20'), minimumPaymentCents: null })).toEqual(none)
    expect(due(card('2026-11-20', { kind: 'student' }))).toEqual(none)
    expect(due({ ...card('2026-11-20'), bankDetails: null })).toEqual(none)
  })
})

describe('debtTerms', () => {
  const terms = (account: Card, paidCents = 0) => debtTerms(account, paidCents, START, PAYDAY)
  const statement = { lastStatementBalanceCents: 80_000, lastStatementDate: '2026-11-01' }

  it('pays down what is left of the statement on a card that charges interest', () => {
    const owing = card('2026-11-20', { ...statement, interestChargedCents: 1_500 })
    expect(terms(owing)).toEqual({
      paydownCents: 80_000,
      statementCents: 80_000,
      minimumCents: 3_500,
      minimumDueCents: 3_500,
      dueDate: '2026-11-20',
    })
    expect(terms(owing, 30_000).paydownCents).toBe(50_000)
    expect(terms(owing, 90_000)).toEqual({
      paydownCents: 0,
      statementCents: 0,
      minimumCents: 0,
      minimumDueCents: 0,
      dueDate: null,
    })
  })

  it("counts the bank's own payment since the statement when it is larger", () => {
    const paid = card('2026-11-20', {
      ...statement,
      interestChargedCents: null,
      lastPaymentCents: 20_000,
      lastPaymentDate: '2026-11-05',
    })
    expect(terms(paid, 5_000).paydownCents).toBe(60_000)
  })

  it('never pays down more than the card owes now', () => {
    const smaller = { ...card('2026-11-20', statement), balanceCents: 40_000 }
    expect(terms(smaller).paydownCents).toBe(40_000)
  })

  it('pays nothing early on a card that charged no interest, but keeps its minimum', () => {
    const inFull = card('2026-11-20', { ...statement, interestChargedCents: 0 })
    expect(terms(inFull)).toEqual({
      paydownCents: 0,
      statementCents: 80_000,
      // Left unpaid past its due date, the statement would start to cost interest.
      startsCharging: true,
      minimumCents: 3_500,
      minimumDueCents: 3_500,
      dueDate: '2026-11-20',
    })
  })

  it.each([
    ['a promotion at 0%', { aprPercent: 0, balanceCents: 80_000 }, 80_000, false],
    ['a 0% rate with nothing at it', { aprPercent: 0, balanceCents: 0 }, 80_000, true],
    ['a statement already paid', { aprPercent: 24.99, balanceCents: null }, 0, false],
  ])('knows whether a statement will start to charge: %s', (_case, rate, owedCents, expected) => {
    const rates = [{ type: 'purchase' as const, interestCents: null, ...rate }]
    const free = { interestChargedCents: 0, rates, lastStatementBalanceCents: owedCents }
    expect(terms(card('2026-11-20', { ...statement, ...free })).startsCharging).toBe(expected)
  })

  /** A $900 purchase on Oct 20 over 9 months, one payment asked for by the Nov 1 statement. */
  const bike: PaymentPlan = {
    ...{ id: 'bike', accountId: 'card', name: 'Bike', amountCents: 90_000, months: 9 },
    startedOn: '2026-10-20',
  }

  it('leaves the later payments of a 0% plan out of what is owed at a rate', () => {
    const planned = { ...card('2026-11-20', statement), paymentPlans: [bike] }
    // The $800 statement needs only what the plan asks for by then: nothing beyond its minimum.
    const whole = { lastStatementBalanceCents: 100_000, interestChargedCents: 0 }
    const free = card('2026-11-20', { ...statement, ...whole })
    expect(terms({ ...free, paymentPlans: [bike] })).toMatchObject({
      ...{ paydownCents: 0, statementCents: 20_000, startsCharging: true, minimumCents: 3_500 },
    })
    expect(terms(planned).paydownCents).toBe(0)
  })

  it('knows a 0% rate the owner’s own plan explains from an offer it knows nothing of', () => {
    const rates = [
      { type: 'special' as const, aprPercent: 0, balanceCents: null, interestCents: null },
    ]
    const offered = card('2026-11-20', { ...statement, rates })
    expect(hasUnknownOffer(offered)).toBe(true)
    expect(hasUnknownOffer({ ...offered, paymentPlans: [bike] })).toBe(false)
    expect(hasUnknownOffer({ ...offered, bankDetails: null })).toBe(false)
  })

  it('pays down the whole balance without a statement', () => {
    expect(terms(card('2026-11-20')).paydownCents).toBe(100_000)
    const manual = {
      ...{ balanceCents: 250_000, minimumPaymentCents: 20_000 },
      ...{ bankDetails: null, paymentPlans: [] },
    }
    expect(terms(manual)).toEqual({
      paydownCents: 250_000,
      statementCents: 0,
      minimumCents: 0,
      minimumDueCents: 0,
      dueDate: null,
    })
  })

  it('owes nothing on a card paid off, or one with no balance from the bank', () => {
    const nothing = {
      paydownCents: 0,
      statementCents: 0,
      minimumCents: 0,
      minimumDueCents: 0,
      dueDate: null,
    }
    expect(terms({ ...card('2026-11-20', statement), balanceCents: 0 })).toEqual(nothing)
    expect(terms({ ...card('2026-11-20', statement), balanceCents: null })).toEqual(nothing)
  })
})

let ctx: Awaited<ReturnType<typeof createTestContext>>

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

describe('splitDebts', () => {
  it("reads each counted card's rate, carried debt and minimum left, payments since the statement off", async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      name: 'Acme Card',
      type: 'credit',
      balanceCents: 120_000,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
         last_statement_balance_cents, last_statement_date, interest_charged_cents, apr_bps)
       VALUES ($1, 'credit', '2026-11-20', 4000, 90000, '2026-11-01', 1800, 2499)`,
      [accountId],
    )
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-08',
      name: 'PAYMENT THANK YOU',
      amountCents: -3_000,
      primary: 'TRANSFER_IN',
    })
    await insertBankAccount(ctx.db, { name: 'Store Card', type: 'credit', balanceCents: 0 })
    expect(await splitDebts(ctx.db, START, PAYDAY, START)).toEqual([
      {
        accountId,
        name: 'Test Acme Card',
        aprBps: 2499,
        // The whole $1,200 balance at 24.99%, as the card interest figure counts it.
        interestCents: 2_499,
        paydownCents: 87_000,
        statementCents: 87_000,
        statementDate: '2026-11-01',
        minimumCents: 1_000,
        minimumDueCents: 1_000,
        dueDate: '2026-11-20',
      },
    ])
  })

  it('counts no interest for a card the bank says charged none', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      name: 'Paid Card',
      type: 'credit',
      balanceCents: 50_000,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, next_payment_due_date, minimum_payment_cents,
         last_statement_balance_cents, last_statement_date, interest_charged_cents, apr_bps)
       VALUES ($1, 'credit', '2026-11-20', 2500, 40000, '2026-11-01', 0, 2499)`,
      [accountId],
    )
    const [card] = await splitDebts(ctx.db, START, PAYDAY, START)
    expect(card).toMatchObject({ paydownCents: 0, interestCents: 0 })
  })
})

describe('billedSince', () => {
  const debt = (statementCents: number, statementDate?: string | null): SplitDebt => ({
    accountId: 'card',
    name: 'Card',
    paydownCents: 0,
    statementCents,
    aprBps: 2499,
    interestCents: 0,
    minimumCents: 0,
    minimumDueCents: 0,
    dueDate: null,
    ...(statementDate !== undefined && { statementDate }),
  })

  it.each([
    ['a later statement', debt(100, '2026-10-20'), debt(100, '2026-11-20'), true],
    ['the same statement, paid down', debt(100, '2026-10-20'), debt(40, '2026-10-20'), false],
    ['a first statement', debt(0, null), debt(50, '2026-11-20'), true],
    ['no statement either time', debt(0, null), debt(0, null), false],
    ['more owed than a plan kept without dates knew', debt(0), debt(50, '2026-11-20'), true],
    ['less owed than a plan kept without dates knew', debt(100), debt(50, '2026-11-20'), false],
  ])('%s', (_case, planned, now, expected) => {
    expect(billedSince([planned], [now])).toBe(expected)
  })

  it('counts a 0% payment plan entered or taken off since', () => {
    const one = debt(100, '2026-10-20')
    const planned = { ...one, laterCents: 5_000 }
    expect(billedSince([one], [planned])).toBe(true)
    expect(billedSince([planned], [one])).toBe(true)
    expect(billedSince([planned], [{ ...planned, statementCents: 40 }])).toBe(false)
  })

  it('counts a card the plan never saw, once it has a statement', () => {
    expect(billedSince([], [debt(50, '2026-11-20')])).toBe(true)
    expect(billedSince([], [debt(0, null)])).toBe(false)
  })
})
