// The best money moves outside the paycheck (bestMoves.ts): which are worth
// raising and in what order, then read from stored data through
// get_best_moves. Every name and amount is made up.

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AvoidableFee } from '../src/domain/avoidableFees.js'
import { bestMovesOf, type MoveSources } from '../src/domain/bestMoves.js'
import type { CardYearFee } from '../src/domain/cardYearFees.js'
import { CARDS, type AheadFacts } from '../src/domain/horizon/ahead.js'
import type { MonthsAhead } from '../src/domain/horizon/changedMonth.js'
import { COMMON_OFFER, moveDebt } from '../src/domain/horizon/moveDebt.js'
import { refundEarly } from '../src/domain/horizon/refundEarly.js'
import { sellToPay } from '../src/domain/horizon/sellToPay.js'
import type { PayWith } from '../src/domain/payWith.js'
import type { ShopAround } from '../src/domain/shopAround.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** A $2,000 card at 24.99%, and $100 a month left to pay it. */
function monthsAhead(facts: Partial<AheadFacts> = {}): MonthsAhead {
  return {
    facts: {
      ...{ debts: [CARD], payoffOrder: 'rate', minimumsOnly: false },
      ...{ monthlyCents: 10_000, costs: [], endings: [], goals: [], ...facts },
    },
    choice: { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 },
    usual: { monthlyCents: 10_000 },
  }
}

const FEE: AvoidableFee = {
  ...{ kind: 'monthly', accountId: 'a1', accountName: 'Old Checking', still: true },
  ...{ totalCents: 12_000, count: 12, lastOn: '2026-11-05' },
}

const INTERNET: ShopAround = {
  ...{ key: 'pine', name: 'Pine Internet', kind: 'internet', payments: [] },
  ...{ monthlyCents: 8_000, beforeMonthlyCents: 6_000, yearlyCents: 96_000 },
}

const TRAVEL_CARD: CardYearFee = {
  ...{ accountId: 'c1', accountName: 'Acme Travel Card', feeCents: 37_000, creditsCents: 12_000 },
  ...{ paidOn: '2026-04-09', beforeCents: null, nextOn: '2027-04-09', credits: [] },
  costCents: 25_000,
}

/** $1,000 a month on a card that carries a balance, with a paid-off one beside it. */
const PAY_WITH: PayWith = {
  charging: [
    {
      ...{ accountId: 'c2', name: 'Old Card', aprPercent: 24, perHundredCents: 200 },
      ...{ monthlyCents: 100_000, yearlyCents: 12_000, bills: [] },
    },
    {
      ...{ accountId: 'c3', name: 'Store Card', aprPercent: null, perHundredCents: null },
      ...{ monthlyCents: 0, yearlyCents: null, bills: [] },
    },
  ],
  free: [{ accountId: 'c4', name: 'Paid Card', monthlyCents: 0, statementCents: 0, payBy: null }],
  ...{ checking: true, yearlyCents: 12_000 },
}
const NOTHING_CHARGES: PayWith = { charging: [], free: [], checking: true, yearlyCents: 0 }

const moves = (sources: Partial<MoveSources> = {}) =>
  bestMovesOf({
    ...{ ahead: null, investedCents: 0, gainCents: null, lossCountsBy: null, returnPercent: 6 },
    ...{
      payWith: NOTHING_CHARGES,
      fees: [],
      costs: [],
      cards: [],
      refund: null,
      today: '2026-12-15',
    },
    ...sources,
  })

describe('bestMovesOf', () => {
  it('puts what can be done today first, then the biggest, each as its own page works it out', () => {
    const ahead = monthsAhead()
    const sold = sellToPay(ahead, 100_000, 6)!
    const moved = moveDebt(ahead.facts, ahead.choice, COMMON_OFFER)!
    const all = moves({
      ...{ ahead, investedCents: 100_000, gainCents: -5_000, lossCountsBy: '2026-12-31' },
      ...{ fees: [FEE], costs: [INTERNET] },
    })
    expect(all.map((move) => move.kind)).toEqual([
      ...['sell_to_pay', 'stop_fee'],
      ...(moved.savesCents > 24_000
        ? ['lower_rate', 'ask_for_quote']
        : ['ask_for_quote', 'lower_rate']),
    ])
    expect(all[0]).toEqual({
      ...{
        kind: 'sell_to_pay',
        takesAnOffer: false,
        worthCents: sold.savesCents,
        gainCents: -5_000,
        lossCountsBy: '2026-12-31',
      },
      ...sold,
    })
    expect(all.find((move) => move.kind === 'lower_rate')).toEqual({
      ...{
        kind: 'lower_rate',
        takesAnOffer: true,
        worthCents: moved.savesCents,
        offer: COMMON_OFFER,
      },
      ...moved,
    })
  })

  it('says what a cost went up by in a year, and keeps a name from a model', () => {
    expect(moves({ costs: [{ ...INTERNET, modelLabel: 'Service payment' }] })).toEqual([
      {
        ...{ kind: 'ask_for_quote', takesAnOffer: true, worthCents: 24_000, cost: 'internet' },
        ...{ key: 'pine', name: 'Pine Internet', modelLabel: 'Service payment' },
        ...{ monthlyCents: 8_000, beforeMonthlyCents: 6_000 },
      },
    ])
  })

  it('keeps new purchases off a card that charges at once, while another way costs nothing', () => {
    expect(moves({ payWith: PAY_WITH })).toEqual([
      {
        ...{ kind: 'use_free_card', takesAnOffer: false, worthCents: 12_000, checking: true },
        // A card with no rate yet has no cost to name.
        charging: [{ accountId: 'c2', name: 'Old Card' }],
        free: [{ accountId: 'c4', name: 'Paid Card' }],
      },
    ])
    expect(moves({ payWith: { ...PAY_WITH, free: [], checking: false } })).toEqual([])
  })

  it('raises a yearly fee by what is left of it after the credits', () => {
    const covered = { ...TRAVEL_CARD, creditsCents: 38_000, costCents: -1_000 }
    expect(moves({ cards: [TRAVEL_CARD, covered] })).toEqual([
      {
        ...{ kind: 'drop_card_fee', takesAnOffer: true, worthCents: 25_000 },
        ...{ accountId: 'c1', accountName: 'Acme Travel Card', nextOn: '2027-04-09' },
        ...{ feeCents: 37_000, creditsCents: 12_000 },
      },
    ])
  })

  it('files early for a refund like the last one while it would pay debt', () => {
    const last = { refundCents: 150_000, cameOn: '2026-04-20' }
    const refund = { ...last, usualOn: '2027-04-20', soonOn: '2027-02-22', mayBeTaxed: null }
    const owing = monthsAhead({ debts: [{ ...CARD, paydownCents: 400_000 }] })
    const early = refundEarly(owing, refund, '2026-12-15')!
    expect(moves({ ahead: owing, refund }).find((move) => move.kind === 'file_early')).toEqual({
      ...{ kind: 'file_early', takesAnOffer: true, worthCents: early.savesCents },
      ...early,
    })
    expect(moves({ refund })).toEqual([])
  })

  it('leaves out what is not worth the time', () => {
    expect(
      moves({
        fees: [
          { ...FEE, still: false },
          { ...FEE, totalCents: 4_900 },
        ],
        costs: [
          { ...INTERNET, beforeMonthlyCents: null },
          { ...INTERNET, beforeMonthlyCents: 9_000 },
          { ...INTERNET, beforeMonthlyCents: 7_900 },
        ],
      }),
    ).toEqual([])
  })

  it('raises a sale only when it beats leaving the money invested', () => {
    const kinds = (sources: Partial<MoveSources>) => moves(sources).map((move) => move.kind)
    const cheap = monthsAhead({ debts: [{ ...CARD, aprBps: 500 }] })
    expect(kinds({ ahead: cheap, investedCents: 100_000 })).not.toContain('sell_to_pay')
    expect(kinds({ ahead: monthsAhead(), investedCents: 0 })).not.toContain('sell_to_pay')
    const minimums = monthsAhead({ minimumsOnly: true })
    expect(kinds({ ahead: minimums, investedCents: 100_000 })).not.toContain('sell_to_pay')
  })
})

describe('get_best_moves', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })
  afterAll(() => ctx.db.end())

  it('gives the figures the pages behind it give', async () => {
    expect(await call('get_best_moves')).toEqual([])

    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    const card = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 1_800_000 },
    })
    await call('update_account', { id: card.accountId, aprPercent: 24.99 })
    await insertBankTransaction(ctx.db, card.accountId, {
      ...{ date: '2026-10-20', name: 'ACME STORE', amountCents: 240_000 },
    })
    await insertBankAccount(ctx.db, {
      ...{ name: 'Shares', type: 'investment', subtype: 'brokerage', balanceCents: 130_000 },
    })
    await insertBankTransaction(ctx.db, accountId, {
      ...{ date: '2026-11-05', name: 'ATM FEE', amountCents: 6_000 },
      ...{ primary: 'BANK_FEES', detailed: 'BANK_FEES_ATM_FEES' },
    })

    const found = await call('get_best_moves')
    const { paid } = await call('get_invested_beside_debt')
    const { yearlyCents } = await call('get_pay_with')
    const { result } = await call('try_lower_rate', { aprPercent: 0, months: 15, feePercent: 3 })
    expect(found.map((move) => [move.kind, move.worthCents])).toEqual([
      ['sell_to_pay', paid!.savesCents],
      ['use_free_card', yearlyCents],
      ['stop_fee', 6_000],
      ['lower_rate', result!.savesCents],
    ])
  })
})
