// A debt free date the owner sets (savings/debtFreeBy.ts): the least the
// cards need a month to be paid off by then, each paycheck's share of it,
// how the split holds it before fun money, and how the money plan says it
// stands. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import { previewing } from '../src/actions/playbook.js'
import { planPayoff, startingMinimums } from '../src/domain/payoff.js'
import { convertCadence } from '../src/lib/periods.js'
import { beyondMinimums } from '../src/domain/retirement/freeMoney.js'
import { splitPaycheck, type SplitFacts } from '../src/domain/playbook/split.js'
import {
  debtFreeReserve,
  monthlyToClear,
  monthsUntil,
  type DebtFreeFacts,
} from '../src/domain/savings/debtFreeBy.js'
import { debtFreeGoal } from '../src/domain/savings/moneyPlan.js'
import type { CardOutlook } from '../src/domain/savings/planOutlook.js'
import { payoffDebts } from '../src/domain/savings/planOutlook.js'
import { settingsSchema } from '../src/domain/settings.js'
import { BASE, CARD, STORE_CARD } from './fixtures/split.js'

/** $600 that comes in the second month. */
const FEE = { name: 'Card fee', amountCents: 60_000, inMonths: 2 }

const DEBTS = payoffDebts([CARD, STORE_CARD])

const FACTS: DebtFreeFacts = {
  debts: [CARD, STORE_CARD],
  debtFreeBy: '2027-06-01',
  payoffOrder: 'rate',
  payCadence: 'biweek',
  monthShape: { costs: [] },
  today: '2026-12-14',
}

describe('monthsUntil', () => {
  it("counts whole months from today's month to the target's", () => {
    expect(monthsUntil('2026-12-14', '2027-06-01')).toBe(6)
    expect(monthsUntil('2026-12-14', '2027-06-30')).toBe(6)
    expect(monthsUntil('2026-12-14', '2026-12-31')).toBe(0)
    expect(monthsUntil('2026-12-14', '2026-11-01')).toBe(-1)
  })
})

describe('monthlyToClear', () => {
  it('finds the least a month that clears every card in time, and a dollar less does not', () => {
    const monthly = monthlyToClear(DEBTS, 6, 'rate', { costs: [] })
    const extra = monthly - startingMinimums(DEBTS)
    expect(planPayoff(DEBTS, extra, 'avalanche').months).toBeLessThanOrEqual(6)
    expect(planPayoff(DEBTS, extra - 100, 'avalanche').months).toBeGreaterThan(6)
  })

  it('asks more for a sooner month, and plans the smallest balance first when asked', () => {
    const inSix = monthlyToClear(DEBTS, 6, 'rate', { costs: [] })
    expect(monthlyToClear(DEBTS, 3, 'rate', { costs: [] })).toBeGreaterThan(inSix)
    expect(monthlyToClear(DEBTS, 6, 'balance', { costs: [] })).toBeGreaterThan(0)
  })

  it('asks more when a yearly cost comes on the way, enough to pay both in time', () => {
    const without = monthlyToClear(DEBTS, 6, 'rate', { costs: [] })
    const monthly = monthlyToClear(DEBTS, 6, 'rate', { costs: [FEE] })
    // The $600 over six months is $100 each, and a little interest while the cards wait for it.
    expect(monthly - without).toBeGreaterThan(10_000)
    expect(monthly - without).toBeLessThan(12_000)
    const minimums = startingMinimums(DEBTS)
    const free = { monthlyCents: monthly, endings: [], costs: [FEE] }
    expect(planPayoff(DEBTS, beyondMinimums(free, minimums), 'avalanche').months).toBe(6)
  })

  it('asks no more for a cost that comes after the date', () => {
    const later = { ...FEE, inMonths: 7 }
    expect(monthlyToClear(DEBTS, 6, 'rate', { costs: [later] })).toBe(
      monthlyToClear(DEBTS, 6, 'rate', { costs: [] }),
    )
  })
})

describe('debtFreeReserve', () => {
  it("holds each paycheck's share of the monthly need, less the minimums already due", () => {
    const monthly = monthlyToClear(DEBTS, 6, 'rate', { costs: [] })
    // A biweekly paycheck's share to the next dollar, less Acme's $50 due before payday.
    const share = Math.ceil(convertCadence(monthly, 'month', 'biweek') / 100) * 100
    expect(debtFreeReserve(FACTS)).toBe(share - 5_000)
  })

  it('holds more with a yearly cost on the way', () => {
    expect(debtFreeReserve({ ...FACTS, monthShape: { costs: [FEE] } })).toBeGreaterThan(
      debtFreeReserve(FACTS),
    )
  })

  it('holds nothing without a date, once its month has come, or with no card worth paying early', () => {
    expect(debtFreeReserve({ ...FACTS, debtFreeBy: null })).toBe(0)
    expect(debtFreeReserve({ ...FACTS, debtFreeBy: '2026-12-31' })).toBe(0)
    expect(debtFreeReserve({ ...FACTS, debts: [{ ...CARD, aprBps: 300 }] })).toBe(0)
  })

  it('never holds less than nothing when the minimums due already cover the need', () => {
    const due = { ...CARD, minimumDueCents: 500_000 }
    expect(debtFreeReserve({ ...FACTS, debts: [due], debtFreeBy: '2031-01-01' })).toBe(0)
  })
})

/** $3,000 of pay, $200 of bills and $2,000 of essentials leave $800; fun wants $500 of it. */
const WITH_FUN: SplitFacts = {
  ...BASE,
  debts: [CARD],
  spending: { ...BASE.spending, funCents: 50_000, fromBudgets: true },
}

const funOf = (facts: SplitFacts) => splitPaycheck(facts).lines.find((l) => l.kind === 'fun')!
const cardOf = (facts: SplitFacts) => splitPaycheck(facts).lines.find((l) => l.kind === 'debt')!

describe('the split with a debt free date', () => {
  it('leaves fun money whole when the cards already get what the date needs', () => {
    const fun = funOf({ ...WITH_FUN, debtFreeReserveCents: 20_000 })
    expect(fun.amountCents).toBe(50_000)
    expect(fun.reason).toBe(
      'What your other budgets allow until payday, to spend however you like.',
    )
  })

  it('trims fun money so the cards get what the date needs, and says why', () => {
    const facts = { ...WITH_FUN, debtFreeReserveCents: 60_000 }
    const fun = funOf(facts)
    // $750 left after the $50 minimum: $600 for the cards, $150 for fun.
    expect(fun.amountCents).toBe(15_000)
    expect(fun.reason).toBe(
      'Less than your budgets allow, so your cards are paid off by the date you set.',
    )
    expect(cardOf(facts).amountCents).toBe(65_000)
  })

  it('leaves no fun money when the date needs all that is left', () => {
    expect(funOf({ ...WITH_FUN, debtFreeReserveCents: 900_000 }).amountCents).toBe(0)
  })

  it('pays only minimums on the minimums plan, whatever the date', () => {
    const facts = { ...WITH_FUN, cardPlan: 'minimums' as const, debtFreeReserveCents: 60_000 }
    expect(funOf(facts).amountCents).toBe(50_000)
  })

  it('blames the musts, not the date, when they leave nothing for fun', () => {
    const short = { ...WITH_FUN, paycheckCents: 100_000, debtFreeReserveCents: 60_000 }
    expect(funOf(short).reason).toBe('Nothing is left for fun once the musts are covered.')
  })

  it('keeps the date with the split, so changing it plans the pay period again', () => {
    expect(splitPaycheck({ ...WITH_FUN, debtFreeBy: '2027-06-01' }).debtFreeBy).toBe('2027-06-01')
  })
})

/** The owner's plan clearing the cards in the given month. */
const clearing = (debtFreeDate: string | null) => ({ debtFreeDate }) as CardOutlook

describe('debtFreeGoal', () => {
  const dated = { ...WITH_FUN, debtFreeBy: '2027-06-01', debtFreeReserveCents: 60_000 }

  it('says nothing without a date', () => {
    expect(debtFreeGoal(WITH_FUN, splitPaycheck(WITH_FUN), clearing('2027-06-01'))).toBeNull()
  })

  it('is on track when the plan clears the cards in that month or sooner, with what it takes from fun', () => {
    const current = splitPaycheck(dated)
    expect(debtFreeGoal(dated, current, clearing('2027-06-01'))).toEqual({
      by: '2027-06-01',
      onTrack: true,
      fromFunCents: 35_000,
    })
    expect(debtFreeGoal(dated, current, clearing('2027-07-01'))!.onTrack).toBe(false)
    expect(debtFreeGoal(dated, current, clearing(null))!.onTrack).toBe(false)
  })
})

describe('previewing a debt free date', () => {
  const settings = settingsSchema.parse({ timeZone: 'America/Denver' })

  it('plans with the date given, none included, and with the one set without one', () => {
    expect(previewing(settings, '2027-06-01').savingsPlan.debtFreeBy).toBe('2027-06-01')
    expect(previewing(settings, null).savingsPlan.debtFreeBy).toBeNull()
    expect(previewing(settings, undefined)).toBe(settings)
  })
})
