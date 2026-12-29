// What to pay with (payWith.ts): which cards charge on a new purchase from
// the day it is made, which stay free and until when, and what a usual month
// on the first kind costs in a year. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { BankDetails } from '../src/domain/liabilities/details.js'
import type { PaymentPlan } from '../src/domain/paymentPlans/plan.js'
import { payWith } from '../src/domain/payWith.js'
import { actionCaller } from './actionCaller.js'
import { NO_DETAILS } from './bankDetails.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const TODAY = '2026-11-17'

describe('payWith', () => {
  /** A card at 24% owing $1,000, with $600 put on it in a usual month and these bank details. */
  const card = (name: string, details: Partial<BankDetails>, fields = {}) => ({
    id: name,
    name,
    aprPercent: 24,
    balanceCents: 100_000,
    minimumPaymentCents: null,
    paymentPlans: [] as PaymentPlan[],
    bankDetails: { ...NO_DETAILS, kind: 'credit' as const, ...details },
    paidCents: 0,
    monthlyCents: 60_000,
    bills: [{ id: 'gym', name: 'Gym', monthlyCents: 4_000 }],
    ...fields,
  })
  /** One that charged interest on its last statement, still unpaid. */
  const CARRIES = { interestChargedCents: 1_800, lastStatementBalanceCents: 90_000 }
  /** One that charged none, with a statement to pay by Dec 4. */
  const CLEAR = {
    interestChargedCents: 0,
    lastStatementBalanceCents: 40_000,
    nextPaymentDueDate: '2026-12-04',
  }
  const sorted = (...cards: ReturnType<typeof card>[]) => payWith(cards, true, TODAY)

  it('charges from day one on a card that carries a balance', () => {
    expect(sorted(card('Acme', CARRIES))).toEqual({
      charging: [
        {
          accountId: 'Acme',
          name: 'Acme',
          aprPercent: 24,
          perHundredCents: 200,
          monthlyCents: 60_000,
          // $12 a month on $600, for half of each month.
          yearlyCents: 7_200,
          bills: [{ id: 'gym', name: 'Gym', monthlyCents: 4_000 }],
        },
      ],
      free: [],
      checking: true,
      yearlyCents: 7_200,
    })
  })

  it('leaves one that carries nothing free, until its statement is due', () => {
    const { free, charging } = sorted(card('Beta', CLEAR))
    expect(charging).toEqual([])
    expect(free).toEqual([
      {
        accountId: 'Beta',
        name: 'Beta',
        monthlyCents: 60_000,
        statementCents: 40_000,
        payBy: '2026-12-04',
      },
    ])
  })

  it('gives no date for a card with its statement paid, or with nothing owed', () => {
    const paid = card('Paid', CARRIES, { paidCents: 90_000 })
    const empty = card('Empty', {}, { balanceCents: 0, bankDetails: null })
    const { free, charging } = sorted(paid, empty)
    expect(charging).toEqual([])
    expect(free.map(({ statementCents, payBy }) => [statementCents, payBy])).toEqual([
      [0, null],
      [0, null],
    ])
  })

  it('charges on a card that is overdue, though its last statement cost nothing', () => {
    const { charging } = sorted(card('Late', { ...CLEAR, isOverdue: true }))
    expect(charging.map(({ name }) => name)).toEqual(['Late'])
  })

  it('leaves out a card with a 0% offer, as new purchases may not share it', () => {
    const rates = [
      { type: 'purchase' as const, aprPercent: 0, balanceCents: 90_000, interestCents: 0 },
    ]
    const { charging, free } = sorted(card('Offer', { ...CLEAR, rates }))
    expect([...charging, ...free]).toEqual([])
  })

  it('has no cost for a card with no rate, and adds up the rest, most used first', () => {
    const { charging, yearlyCents } = sorted(
      card('Acme', CARRIES),
      card('NoRate', CARRIES, { aprPercent: null, monthlyCents: 5_000 }),
      card('Most', CARRIES, { monthlyCents: 120_000 }),
    )
    expect(charging.map(({ name }) => name)).toEqual(['Most', 'Acme', 'NoRate'])
    expect(charging.at(-1)).toMatchObject({ perHundredCents: null, yearlyCents: null })
    expect(yearlyCents).toBe(14_400 + 7_200)
  })
})

describe('get_pay_with', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
    ctx.now = () => new Date('2027-01-20T18:00:00Z')
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
  })

  /** A bank card at 24% carrying a balance. */
  async function carryingCard() {
    const { accountId } = await insertBankAccount(ctx.db, {
      name: 'Acme Card',
      type: 'credit',
      subtype: 'credit card',
      balanceCents: 300_000,
    })
    await ctx.db.query(
      `INSERT INTO account_liabilities (account_id, kind, last_statement_balance_cents,
         last_statement_date, apr_bps, interest_charged_cents)
       VALUES ($1, 'credit', 250000, '2027-01-05', 2400, 5000)`,
      [accountId],
    )
    return accountId
  }

  const spend = (accountId: string, date: string, amountCents: number, detailed?: string) =>
    insertBankTransaction(ctx.db, accountId, { date, name: 'SHOP', amountCents, detailed })

  it('says nothing charges with no cards', async () => {
    expect(await call('get_pay_with')).toEqual({
      charging: [],
      free: [],
      checking: false,
      yearlyCents: 0,
    })
  })

  it('counts purchases less refunds on ordinary days, never payments, interest or holidays', async () => {
    await insertBankAccount(ctx.db, { subtype: 'checking' })
    const cardId = await carryingCard()
    await insertBankAccount(ctx.db, { name: 'Unused Card', type: 'credit', balanceCents: 0 })
    // Ninety-one ordinary days before Jan 20 reach back past the holidays to Sep 15.
    await spend(cardId, '2026-06-01', 77_700)
    await spend(cardId, '2026-10-01', 200_000)
    await spend(cardId, '2027-01-10', 110_000)
    await spend(cardId, '2027-01-11', -10_000, 'GENERAL_MERCHANDISE_SUPERSTORES')
    await spend(cardId, '2026-12-10', 90_000)
    await spend(cardId, '2027-01-05', 5_000, 'BANK_FEES_INTEREST_CHARGE')
    await spend(cardId, '2027-01-12', -150_000, 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT')
    const ways = await call('get_pay_with')
    expect(ways.checking).toBe(true)
    expect(ways.free).toEqual([
      expect.objectContaining({ monthlyCents: 0, statementCents: 0, payBy: null }),
    ])
    // $3,000 over 91 days is a third of that a month.
    expect(ways.charging).toHaveLength(1)
    expect(ways.charging[0]!.monthlyCents).toBe(Math.round((300_000 * 365.25) / 12 / 91))
    expect(ways.charging[0]).toMatchObject({ aprPercent: 24, perHundredCents: 200 })
    expect(ways.yearlyCents).toBe(ways.charging[0]!.yearlyCents)
  })

  it('lists the bills that go on a card that charges, the dearest first, and no other', async () => {
    const checking = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const cardId = await carryingCard()
    const bill = (name: string, amountCents: number, accountId: string) =>
      ctx.db.query(
        `INSERT INTO bills (name, amount_cents, cadence, anchor_date, account_id)
         VALUES ($1, $2, 'month', '2027-02-01', $3)`,
        [name, amountCents, accountId],
      )
    await bill('Music', 1_100, cardId)
    await bill('Insurance', 12_000, cardId)
    await bill('Rent', 150_000, checking.accountId)
    const [charging] = (await call('get_pay_with')).charging
    expect(charging!.bills).toEqual([
      { id: expect.any(String), name: 'Insurance', monthlyCents: 12_000 },
      { id: expect.any(String), name: 'Music', monthlyCents: 1_100 },
    ])
  })
})
