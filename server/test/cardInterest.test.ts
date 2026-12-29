// What credit card balances cost in interest a month (cardInterest.ts), and
// get_card_interest, which names cards with no account number.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  cardInterest,
  cardInterestTotal,
  monthlyInterest,
  type InterestAccount,
} from '../src/domain/cardInterest.js'
import { actionCaller } from './actionCaller.js'
import { NO_DETAILS } from './bankDetails.js'
import { interestPaidOf } from '../src/domain/interestPaid.js'
import { INTEREST_CHARGE_CODE } from '../src/domain/liabilities/interestCharges.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'
import { withoutUuids } from './uuids.js'

const card = (fields: Partial<InterestAccount> = {}): InterestAccount => ({
  id: 'card-1',
  name: 'Sapphire',
  kind: 'credit_card',
  balanceCents: 240_000,
  aprPercent: 24.99,
  hidden: false,
  unsharedAt: null,
  bankDetails: null,
  paymentPlans: [],
  ...fields,
})

describe('monthlyInterest', () => {
  it('is the balance times the APR over twelve, to the cent', () => {
    // $2,400 at 24.99%: $49.98 a month.
    expect(monthlyInterest(240_000, 24.99)).toBe(4_998)
    expect(monthlyInterest(100_000, 0)).toBe(0)
  })

  it('rounds an exact half cent up, which float math would round down', () => {
    // $200 at 24.99% is 416.5 cents; $1,800 at 19.99% is 2,998.5 cents.
    expect(monthlyInterest(20_000, 24.99)).toBe(417)
    expect(monthlyInterest(180_000, 19.99)).toBe(2_999)
  })
})

describe('cardInterest', () => {
  it('is null for a card that owes nothing, an overpaid card, or another kind of account', () => {
    expect(cardInterest(card({ balanceCents: 0 }))).toBeNull()
    expect(cardInterest(card({ balanceCents: -500 }))).toBeNull()
    expect(cardInterest(card({ balanceCents: null }))).toBeNull()
    expect(cardInterest(card({ kind: 'loan' }))).toBeNull()
    expect(cardInterest(card({ unsharedAt: '2026-11-01' }))).toBeNull()
  })

  it('goes by the kind, so a card the owner calls a loan or other leaves the figure', () => {
    expect(cardInterest(card({ kind: 'other' }))).toBeNull()
  })

  it('still counts a hidden card, which costs interest all the same', () => {
    expect(cardInterest(card({ hidden: true }))?.monthlyInterestCents).toBe(4_998)
  })

  it('costs nothing on a card its bank charged no interest, and as usual when it does not say', () => {
    const said = (interestChargedCents: number | null) =>
      cardInterest(card({ bankDetails: { ...NO_DETAILS, interestChargedCents } }))
        ?.monthlyInterestCents
    expect(said(0)).toBe(0)
    expect(said(1_250)).toBe(4_998)
    expect(said(null)).toBe(4_998)
  })

  it('costs nothing once the latest statement is paid, and all of it while some is left', () => {
    const paid = (lastPaymentCents: number, lastPaymentDate = '2026-12-15') =>
      cardInterest(
        card({
          bankDetails: {
            ...NO_DETAILS,
            lastStatementBalanceCents: 64_250,
            lastStatementDate: '2026-11-25',
            lastPaymentCents,
            lastPaymentDate,
          },
        }),
      )?.monthlyInterestCents
    expect(paid(64_300)).toBe(0)
    expect(paid(50_000)).toBe(4_998)
    // A payment from before the statement went toward the one before.
    expect(paid(64_300, '2026-11-20')).toBe(4_998)
  })

  it('has no figure until the card has an APR', () => {
    expect(cardInterest(card({ aprPercent: null }))).toEqual({
      id: 'card-1',
      name: 'Sapphire',
      balanceCents: 240_000,
      aprPercent: null,
      monthlyInterestCents: null,
    })
  })
})

describe('cardInterestTotal', () => {
  it('adds up the cards with an APR, counts those without, and leaves hidden ones out', () => {
    const total = cardInterestTotal([
      card({ id: 'b', name: 'Venture', balanceCents: 120_000, aprPercent: 20 }),
      card({ id: 'a', name: 'Amex', aprPercent: null }),
      card(),
      card({ id: 'h', name: 'Hidden', hidden: true }),
    ])
    expect(total.cards.map((one) => one.name)).toEqual(['Amex', 'Sapphire', 'Venture'])
    // $49.98 + $20 a month.
    expect(total.monthlyInterestCents).toBe(6_998)
    expect(total.missingApr).toBe(1)
  })

  it('lists a card paid in full each month and adds nothing for it', () => {
    const paidInFull = card({
      id: 'p',
      name: 'Prime',
      bankDetails: { ...NO_DETAILS, interestChargedCents: 0 },
    })
    const total = cardInterestTotal([card(), paidInFull])
    expect(total.cards.map((one) => one.name)).toEqual(['Prime', 'Sapphire'])
    expect(total).toMatchObject({ monthlyInterestCents: 4_998, missingApr: 0 })
  })

  it('is empty with no card carrying a balance', () => {
    expect(cardInterestTotal([card({ balanceCents: 0 })])).toEqual({
      cards: [],
      monthlyInterestCents: 0,
      missingApr: 0,
    })
  })
})

describe('get_card_interest', () => {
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
  })

  it('reads each card from the bank, and the APR the owner entered', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      name: 'Rewards Card 7781',
      type: 'credit',
      balanceCents: 300_000,
      mask: '7781',
    })
    await insertBankAccount(ctx.db, { name: 'Travel Card', type: 'credit', balanceCents: 50_000 })
    await insertBankAccount(ctx.db, { name: 'Checking', balanceCents: 900_000 })
    expect(await call('get_card_interest')).toMatchObject({
      monthlyInterestCents: 0,
      missingApr: 2,
    })

    await call('update_account', { id: accountId, aprPercent: 18 })
    const interest = await call('get_card_interest')
    // $3,000 at 18%: $45 a month.
    expect(interest).toMatchObject({ monthlyInterestCents: 4_500, missingApr: 1 })
    expect(interest.cards).toHaveLength(2)
    expect(withoutUuids(JSON.stringify(interest))).not.toContain('7781')
  })

  it('leaves out a card the owner re-kinded as a loan, as Accounts does', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      name: 'Line of credit',
      type: 'credit',
      balanceCents: 100_000,
    })
    await call('update_account', { id: accountId, aprPercent: 12, kind: 'loan' })
    expect(await call('get_card_interest')).toMatchObject({
      cards: [],
      monthlyInterestCents: 0,
      missingApr: 0,
    })
  })

  it('adds up the interest the banks charged each month this past year', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'Card', type: 'credit' })
    const charge = (date: string, amountCents: number, detailed = INTEREST_CHARGE_CODE) =>
      insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'Purchase Interest Charge',
        amountCents,
        primary: 'BANK_FEES',
        detailed,
      })
    await charge('2026-11-03', 9_000)
    await charge('2026-10-03', 12_000)
    await charge('2026-10-20', -2_000)
    // A late fee is no interest, and a charge over a year ago is out of range.
    await charge('2026-10-04', 4_000, 'BANK_FEES_LATE_PAYMENT')
    await charge('2025-10-03', 15_000)
    const { paid } = await call('get_card_interest')
    expect(paid.months).toHaveLength(12)
    expect(paid.months.at(-1)).toEqual({ month: '2026-11-01', cents: 9_000 })
    expect(paid.months.at(-2)).toEqual({ month: '2026-10-01', cents: 10_000 })
    expect(paid.months[0]).toEqual({ month: '2025-12-01', cents: 0 })
    expect(paid.totalCents).toBe(19_000)
  })
})

describe('interestPaidOf', () => {
  it('never shows a month as less than nothing', () => {
    const paid = interestPaidOf(new Map([['2026-11-01', -500]]), '2026-11-17')
    expect(paid.months.at(-1)).toEqual({ month: '2026-11-01', cents: 0 })
    expect(paid.totalCents).toBe(0)
  })
})
