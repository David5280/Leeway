import { describe, expect, it } from 'vitest'
import {
  CARDS,
  debtsAhead,
  lookAhead,
  paidOffBy,
  type AheadFacts,
  type AheadGoal,
  type DebtAhead,
} from '../src/domain/horizon/ahead.js'
import { debtsAfter } from '../src/domain/playbook/debtsAfter.js'
import { MAX_MONTHS, planPayoff, startingMinimums } from '../src/domain/payoff.js'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import { payoffDebts } from '../src/domain/savings/planOutlook.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

/** $800 billed at 29.99%, free of interest until its due date. */
const FREE: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }

const goal = (id: string, remainingCents: number, extra: Partial<AheadGoal> = {}): AheadGoal => ({
  id,
  name: id,
  remainingCents,
  setAsideMonthlyCents: 0,
  sharePercent: 100,
  ...extra,
})

const TRIP = goal('trip', 100_000)
const FUND = goal('fund', 150_000)

/** $500 free a month and $2,000 on one card, or the changes given. */
const facts = (changes: Partial<AheadFacts> = {}): AheadFacts => ({
  debts: [CARD],
  payoffOrder: 'rate',
  minimumsOnly: false,
  monthlyCents: 50_000,
  costs: [],
  endings: [],
  goals: [TRIP, FUND],
  ...changes,
})

const look = (changes: Partial<AheadFacts>, order: string[], toCardsCents = 0) =>
  lookAhead(facts(changes), { order, toCardsCents, toGoalsCents: 0 })

/** What $500 a month leaves beyond the card's first minimum. */
const EXTRA = 50_000 - startingMinimums(payoffDebts([CARD]))

const owed = (debts: SplitDebt[]) => debts.map((debt) => debt.paydownCents)

describe('debtsAfter', () => {
  it('pays a statement still free of interest whole first, then the highest rate', () => {
    expect(owed(debtsAfter([CARD, FREE], 105_000, 'rate'))).toEqual([175_000, 0])
  })

  it('carries what is left of a free statement that could not be cleared', () => {
    // $50 meets the other card's minimum, and $400 goes to the higher rate.
    expect(owed(debtsAfter([CARD, FREE], 45_000, 'rate'))).toEqual([195_000, 40_000])
    expect(owed(debtsAfter([CARD, FREE], 0, 'rate'))).toEqual([200_000, 80_000])
  })

  it('never pays more than is owed', () => {
    expect(owed(debtsAfter([CARD, FREE], 9_000_000, 'rate'))).toEqual([0, 0])
  })

  it('leaves a balance at 0% alone', () => {
    const promotion: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: false }
    expect(owed(debtsAfter([promotion], 0, 'rate'))).toEqual([0])
  })
})

describe('paidOffBy', () => {
  it('names the cards a payment clears', () => {
    expect([...paidOffBy(facts({ debts: [CARD, FREE] }), 85_000)]).toEqual([FREE.accountId])
    expect(paidOffBy(facts({ debts: [CARD, FREE] }), 0).size).toBe(0)
  })
})

describe('lookAhead', () => {
  it('fills goals first to last from the free money when nothing is owed', () => {
    const ahead = look({ debts: [] }, [CARDS, 'trip', 'fund'])
    expect(ahead.doneIn).toEqual({ [CARDS]: 0, trip: 2, fund: 5 })
    expect(ahead.savedByMonth).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000])
    expect(ahead.interestCents).toBe(0)
  })

  it('clears the cards as every payoff plan does, then moves on to the goals', () => {
    const ahead = look({}, [CARDS, 'trip', 'fund'])
    const plan = planPayoff(payoffDebts([CARD]), EXTRA, 'avalanche')
    expect(ahead.owedByMonth).toEqual(plan.owedByMonth)
    expect(ahead.interestCents).toBe(plan.totalInterestCents)
    expect(ahead.doneIn[CARDS]).toBe(5)
    // What the fifth month leaves goes to the trip the same month, so not a dollar goes missing.
    const spent = 5 * 50_000 - 200_000 - plan.totalInterestCents
    expect(ahead.savedByMonth[5]).toBe(spent)
    expect(ahead.doneIn).toMatchObject({ trip: 7, fund: 10 })
  })

  it('counts a payment made today, so the cards clear sooner and cost less', () => {
    const waited = look({}, [CARDS, 'trip'])
    const paid = look({}, [CARDS, 'trip'], 100_000)
    expect(paid.owedByMonth[0]).toBe(100_000)
    expect(paid.doneIn[CARDS]!).toBeLessThan(waited.doneIn[CARDS]!)
    expect(paid.interestCents).toBeLessThan(waited.interestCents)
  })

  it('shows what putting a goal before the cards costs', () => {
    const cardsFirst = look({}, [CARDS, 'trip', 'fund'])
    const tripFirst = look({}, ['trip', CARDS, 'fund'])
    expect(tripFirst.doneIn['trip']!).toBeLessThan(cardsFirst.doneIn['trip']!)
    expect(tripFirst.doneIn[CARDS]!).toBeGreaterThan(cardsFirst.doneIn[CARDS]!)
    expect(tripFirst.interestCents).toBeGreaterThan(cardsFirst.interestCents)
  })

  it('still pays the minimums while a goal goes first', () => {
    const ahead = look({}, ['trip', CARDS])
    // $1,000 at $500 less the card's minimum takes three months.
    expect(ahead.doneIn['trip']).toBe(3)
    expect(ahead.owedByMonth[2]!).toBeLessThan(ahead.owedByMonth[1]!)
  })

  it('gives a goal with a share only that much until the cards clear', () => {
    const cushion = goal('cushion', 100_000, { sharePercent: 50 })
    const ahead = look({ goals: [cushion] }, ['cushion', CARDS])
    expect(ahead.savedByMonth[1]).toBe(Math.floor(EXTRA / 2))
    expect(ahead.doneIn['cushion']).toBe(5)
  })

  it('gives that goal everything once the cards are clear', () => {
    const cushion = goal('cushion', 200_000, { sharePercent: 10 })
    const ahead = look({ goals: [cushion] }, ['cushion', CARDS])
    const clear = ahead.doneIn[CARDS]!
    expect(ahead.savedByMonth[clear + 2]! - ahead.savedByMonth[clear + 1]!).toBe(50_000)
  })

  it("keeps the budget's own set-asides going while the cards are paid", () => {
    const trip = goal('trip', 60_000, { setAsideMonthlyCents: 20_000 })
    const ahead = look({ goals: [trip] }, [CARDS, 'trip'])
    expect(ahead.doneIn).toEqual({ [CARDS]: 5, trip: 3 })
    expect(ahead.savedByMonth).toEqual([0, 20_000, 40_000, 60_000])
  })

  it('starts charging a free statement that is not paid, and never charges one that is', () => {
    const paid = look({ debts: [FREE] }, [CARDS], 80_000)
    expect(paid).toMatchObject({ interestCents: 0, owedByMonth: [0] })
    expect(look({ debts: [FREE] }, [CARDS]).interestCents).toBeGreaterThan(0)
  })

  it('has a goal already met done now', () => {
    expect(look({ debts: [], goals: [goal('met', 0)] }, ['met', CARDS])).toMatchObject({
      doneIn: { met: 0, [CARDS]: 0 },
      savedByMonth: [0],
    })
  })

  it('puts what goes to the goals today toward them first to last', () => {
    const choice = { order: [CARDS, 'trip', 'fund'], toCardsCents: 0 }
    const ahead = lookAhead(facts({ debts: [] }), { ...choice, toGoalsCents: 130_000 })
    expect(ahead.doneIn).toMatchObject({ trip: 0, fund: 3 })
    expect(ahead.savedByMonth).toEqual([130_000, 180_000, 230_000, 250_000])
    // More than every goal needs is not saved toward them.
    const plenty = lookAhead(facts({ debts: [] }), { ...choice, toGoalsCents: 900_000 })
    expect(plenty.savedByMonth).toEqual([250_000])
  })

  it('says a goal is never met with no money free, the cards still at their minimums', () => {
    const { doneIn } = look({ monthlyCents: 0 }, [CARDS, 'trip', 'fund'])
    expect(doneIn).toMatchObject({ trip: null, fund: null })
    expect(doneIn[CARDS]).toBe(planPayoff(payoffDebts([CARD]), 0, 'avalanche').months)
  })

  it('looks no further than the plan does', () => {
    const ahead = look({ debts: [], monthlyCents: 1 }, [CARDS, 'trip'])
    expect(ahead.doneIn['trip']).toBeNull()
    expect(ahead.savedByMonth).toHaveLength(MAX_MONTHS + 1)
  })

  it('puts goals after the cards when the list leaves the cards out', () => {
    const listed = look({}, [CARDS, 'trip'])
    expect(look({}, ['trip']).doneIn).toEqual(listed.doneIn)
  })

  it('skips an id that is no longer a goal', () => {
    expect(look({}, ['gone', CARDS, 'trip']).doneIn).toEqual(look({}, [CARDS, 'trip']).doneIn)
  })

  it('spends no dollar twice: what is saved and paid never passes what came in', () => {
    const orders = [
      [CARDS, 'trip', 'fund'],
      ['trip', CARDS, 'fund'],
      ['fund', 'trip', CARDS],
    ]
    for (const order of orders) {
      const { owedByMonth, savedByMonth, interestCents, doneIn } = look(
        { debts: [CARD, FREE] },
        order,
      )
      const months = Math.max(...Object.values(doneIn).map((month) => month!))
      const paid = owedByMonth[0]! + interestCents
      expect(savedByMonth.at(-1)).toBe(250_000)
      expect(paid + 250_000).toBeLessThanOrEqual(months * 50_000)
      expect(paid + 250_000).toBeGreaterThan((months - 1) * 50_000)
    }
  })
})

describe('a loan that ends', () => {
  const car = { name: 'Car loan', monthlyCents: 50_000, inMonths: 2 }
  const order = [CARDS, 'trip', 'fund']

  it('joins the free money from the month after its last payment', () => {
    // The trip takes $500 in each of its first two months, then $1,000 a month.
    const clear = look({ debts: [], endings: [car] }, order)
    expect(clear.savedByMonth).toEqual([0, 50_000, 100_000, 200_000, 250_000])
    expect(clear.doneIn).toMatchObject({ trip: 2, fund: 4 })
  })

  it('leaves the months before it as they were, and clears the cards sooner after', () => {
    const before = look({}, order)
    const after = look({ endings: [car] }, order)
    expect(after.owedByMonth.slice(0, 3)).toEqual(before.owedByMonth.slice(0, 3))
    expect(after.owedByMonth[3]).toBeLessThan(before.owedByMonth[3]!)
    expect(after.interestCents).toBeLessThan(before.interestCents)
  })
})

describe('minimums only', () => {
  const owing = { debts: [CARD, STORE_CARD], minimumsOnly: true }

  it('never pays the cards extra while they are last in the list, goals met or not', () => {
    const minimums = planPayoff(payoffDebts(debtsAfter(owing.debts, 0, 'rate')), 0, 'minimums')
    const ahead = look(owing, ['trip', 'fund', CARDS])
    expect(ahead.owedByMonth).toEqual(minimums.owedByMonth)
    expect(ahead.interestCents).toBe(minimums.totalInterestCents)
    // The goals get everything beyond them.
    expect(ahead.doneIn).toMatchObject({ trip: 3, fund: 7 })
  })

  it('pays them extra once the owner puts them ahead of something', () => {
    const order = ['trip', CARDS, 'fund']
    expect(look(owing, order)).toEqual(look({ ...owing, minimumsOnly: false }, order))
  })
})

describe('debtsAhead', () => {
  const debts = [CARD, STORE_CARD]
  const choice = { order: ['trip', CARDS, 'fund'], toCardsCents: 20_000, toGoalsCents: 0 }
  const each = (more = 0, changes: Partial<AheadFacts> = {}) =>
    debtsAhead(facts({ debts, ...changes }), choice, more)
  const inAll = (list: DebtAhead[], month: number) =>
    list.reduce((sum, debt) => sum + (debt.owedByMonth[month] ?? 0), 0)

  it('adds up to the very months, interest and balances of lookAhead', () => {
    const all = lookAhead(facts({ debts }), choice)
    const { months, totalInterestCents, debts: list } = each()
    expect({ months, totalInterestCents }).toEqual({
      months: all.doneIn[CARDS],
      totalInterestCents: all.interestCents,
    })
    expect(all.owedByMonth.slice(1).map((_, at) => inAll(list, at + 1))).toEqual(
      all.owedByMonth.slice(1),
    )
  })

  it('starts each from what it owes before today, in the order they are paid off', () => {
    const { debts: list } = each()
    expect(inAll(list, 0)).toBe(debts.reduce((sum, debt) => sum + debt.paydownCents, 0))
    expect(list.map((debt) => debt.months)).toEqual(
      [...list.map((debt) => debt.months!)].sort((a, b) => a - b),
    )
    for (const { months, owedByMonth } of list) expect(owedByMonth[months!]).toBe(0)
  })

  it('names the debt extra goes to first, by the owner’s own order', () => {
    expect(each().target).toMatchObject({ id: STORE_CARD.accountId })
    const small = { ...CARD, paydownCents: 10_000 }
    const bySize = { debts: [small, STORE_CARD], payoffOrder: 'balance' as const }
    expect(debtsAhead(facts(bySize), { ...choice, toCardsCents: 0 }).target!.id).toBe(
      CARD.accountId,
    )
  })

  it('finishes sooner and for less with more a month, and pays no less than the minimums', () => {
    const [less, planned, more] = [-1_000_000, 0, 10_000].map((cents) => each(cents))
    expect(more!.monthlyCents).toBe(planned!.monthlyCents + 10_000)
    expect(more!.months).toBeLessThan(planned!.months!)
    expect(more!.totalInterestCents).toBeLessThan(planned!.totalInterestCents)
    expect(less!.monthlyCents).toBe(less!.minimumsCents)
    expect(less!.months).toBeGreaterThan(planned!.months!)
  })

  it('pays beyond the minimums when asked to, on a plan that pays only those', () => {
    const last = { ...choice, order: ['trip', 'fund', CARDS] }
    const only = (more: number) => debtsAhead(facts({ debts, minimumsOnly: true }), last, more)
    expect(only(5_000).monthlyCents).toBe(only(0).monthlyCents + 5_000)
    expect(only(5_000).months).toBeLessThan(only(0).months!)
  })

  it('lists one that today clears as done, with nothing left to pay', () => {
    const cleared = debtsAhead(facts({ debts }), { ...choice, toCardsCents: 9_000_000 })
    expect(cleared).toMatchObject({
      months: 0,
      monthlyCents: 0,
      totalInterestCents: 0,
      target: null,
    })
    expect(cleared.debts.map((debt) => debt.months)).toEqual([0, 0])
    expect(cleared.debts[0]!.owedByMonth[1]).toBe(0)
  })
})
