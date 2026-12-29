// The months ahead read on different days: a plan keeps its date between
// paydays and when the month turns, because its first month also holds what
// is left of this one. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { moveDebt } from '../src/domain/horizon/moveDebt.js'
import { firstMonthFrom } from '../src/domain/pay/firstMonth.js'
import { payoffMonth, planPayoff, stepsIn } from '../src/domain/payoff.js'
import { beyondMinimums } from '../src/domain/retirement/freeMoney.js'
import { payoffDebts } from '../src/domain/savings/planOutlook.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** Paid every other Tuesday. */
const PAYDAYS = ['2026-12-22', '2027-01-05', '2027-01-19', '2027-02-02', '2027-02-16']
const holds = (today: string) =>
  firstMonthFrom(today, 'biweek', (last) => PAYDAYS.filter((day) => day > today && day <= last))

describe('firstMonthFrom', () => {
  it('adds the paychecks still to come this month to the next month', () => {
    // A paycheck every two weeks is 12 of 26 parts of a month.
    expect(holds('2027-01-01')).toBeCloseTo(1 + 24 / 26, 2)
    expect(holds('2027-01-05')).toBeCloseTo(1 + 12 / 26, 2)
    expect(holds('2027-01-31')).toBe(1)
  })
})

describe('stepsIn', () => {
  it('begins a first month that holds more with what is left of this one', () => {
    expect(stepsIn(1, 1.5)).toEqual([
      { months: 0.5, share: 0.5 / 1.5 },
      { months: 1, share: 1 / 1.5 },
    ])
    expect(stepsIn(1, 1)).toEqual([{ months: 1, share: 1 }])
    expect(stepsIn(2, 1.5)).toEqual([{ months: 1, share: 1 }])
  })
})

const DEBT = { ...CARD, paydownCents: 420_000, statementCents: 420_000 }

/** $4,200 owed and $500 free a month, the first month holding this many. */
const facts = (firstMonth: number, changes: Partial<AheadFacts> = {}): AheadFacts => ({
  ...{ debts: [DEBT], payoffOrder: 'rate', minimumsOnly: false },
  ...{ monthlyCents: 50_000, costs: [], endings: [], goals: [], firstMonth },
  ...changes,
})
const choice = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }
const goneOn = (today: string, changes: Partial<AheadFacts> = {}) =>
  payoffMonth(today, lookAhead(facts(holds(today), changes), choice).doneIn[CARDS]!)

describe('the months ahead as the month turns', () => {
  it('keep the debt free date, where counting whole months from today moved it', () => {
    expect(goneOn('2026-12-31')).toBe('2027-10-01')
    expect(goneOn('2027-01-01')).toBe('2027-10-01')
    const whole = lookAhead(facts(1), choice).doneIn[CARDS]!
    expect(payoffMonth('2027-01-01', whole)).toBe('2027-11-01')
  })

  it('charge about the same interest too', () => {
    const interest = (today: string) => lookAhead(facts(holds(today)), choice).interestCents
    expect(Math.abs(interest('2026-12-31') - interest('2027-01-01'))).toBeLessThan(1_500)
  })

  it('pay a yearly cost and an even share of a set-aside from all the first month holds', () => {
    const free = { ...facts(1.5), costs: [{ name: 'Fee', amountCents: 20_000, inMonths: 1 }] }
    // $750, less $150 of minimums and the $200 cost.
    expect(beyondMinimums(free, 10_000)(1)).toBe(40_000)
    expect(beyondMinimums(free, 10_000)(2)).toBe(40_000)
    const goal = { id: 'trip', name: 'Trip', remainingCents: 30_000, sharePercent: 100 }
    const goals = [{ ...goal, setAsideMonthlyCents: 20_000 }]
    const { savedByMonth } = lookAhead(facts(1.5, { goals }), { ...choice, order: ['trip', CARDS] })
    expect(savedByMonth.slice(0, 2)).toEqual([0, 30_000])
  })

  it('compare moving the debt from the same first month', () => {
    const same = { aprBps: DEBT.aprBps!, months: null, feeBps: 0 }
    const { stay, move } = moveDebt(facts(1.9), choice, same)!
    expect(move.months).toBe(stay.months)
    expect(Math.abs(move.costCents - stay.costCents)).toBeLessThan(100)
  })
})

describe('planPayoff with a longer first month', () => {
  it('pays the same a month, minimums and a fixed extra included', () => {
    const debts = payoffDebts([DEBT])
    const plain = planPayoff(debts, 20_000, 'avalanche')
    const longer = planPayoff(debts, 20_000, 'avalanche', 1.5)
    expect(longer.monthlyPaymentCents).toBe(plain.monthlyPaymentCents)
    // The first month pays half a month more, less the interest of that half.
    const more = plain.owedByMonth[1]! - longer.owedByMonth[1]!
    expect(more).toBeGreaterThan(plain.monthlyPaymentCents * 0.3)
    expect(more).toBeLessThan(plain.monthlyPaymentCents * 0.5)
    expect(planPayoff(debts, 0, 'minimums', 1.5).owedByMonth[1]).toBeLessThan(
      planPayoff(debts, 0, 'minimums').owedByMonth[1]!,
    )
  })
})

describe('the debt free date from stored data', () => {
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

  it('is the same on the last of the month and the first', async () => {
    const { accountId: checking } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, checking, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      await insertBankTransaction(ctx.db, checking, { date, name: 'SHOP', amountCents: 150_000 })
    }
    const { accountId: card } = await insertBankAccount(ctx.db, {
      ...{ name: 'Acme Card', type: 'credit', balanceCents: 900_000 },
    })
    await call('update_account', { id: card, aprPercent: 24.99 })
    await call('update_settings', { savingsPlan: { cardPlan: 'statement' } })
    const dateOn = async (day: string) => {
      ctx.setNow(new Date(`${day}T18:00:00Z`))
      const plans = await call('plan_debt_payoff', {})
      const { ahead, today } = await call('get_horizon')
      expect(payoffMonth(today, ahead!.plan.doneIn[CARDS]!)).toBe(plans.yourPlan!.debtFreeDate)
      expect(plans.avalanche.debtFreeDate).toBe(plans.yourPlan!.debtFreeDate)
      return plans.yourPlan!.debtFreeDate
    }
    expect(await dateOn('2026-12-01')).toBe(await dateOn('2026-11-30'))
  })
})
