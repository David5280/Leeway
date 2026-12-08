// The paycheck split follows the owner's money plan beyond the card plan:
// which debt extra goes to first, how big the starter cushion is, and how
// much of what is left goes to it while it fills. Every name and amount is
// made up.

import { describe, expect, it } from 'vitest'
import { splitPaycheck, type SplitFacts } from '../src/domain/playbook/split.js'
import { BASE, CARD, STORE_CARD } from './fixtures/split.js'

/** The starter cushion short $1,000 and the fund short $3,000. */
const CUSHION: SplitFacts['emergency'] = {
  goalId: 'goal-fund',
  starterShortCents: 100_000,
  shortCents: 300_000,
  homed: true,
}

/** Acme with a smaller balance than the store card, at a lower rate. */
const SMALL_CARD = { ...CARD, paydownCents: 50_000, statementCents: 50_000 }

const debtLines = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.filter((line) => line.kind === 'debt')

/** [label, amount] of each debt line, in order. */
const debts = (facts: SplitFacts) => debtLines(facts).map((line) => [line.label, line.amountCents])

const fundOf = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.find((line) => line.kind === 'emergency_fund')?.amountCents ?? 0

describe('payoff order', () => {
  // $750 left after the musts (Acme's $50 minimum among them), cushion full.
  const facts = { ...BASE, debts: [SMALL_CARD, STORE_CARD] }

  it('sends extra to the highest rate first by default', () => {
    expect(debts(facts)).toEqual([
      ['Store Card', 75_000],
      ['Acme Card', 5_000],
    ])
  })

  it('sends extra to the smallest balance first when the owner picks it', () => {
    const balance = { ...facts, payoffOrder: 'balance' as const }
    // Acme's $500 is cleared in full; the rest goes on to the store card.
    expect(debts(balance)).toEqual([
      ['Acme Card', 50_000],
      ['Store Card', 30_000],
    ])
    const [first, next] = debtLines(balance)
    expect(first!.reason).toMatch(/Your smallest balance, so it is cleared soonest\.$/)
    expect(next!.reason).toBe('Your next smallest balance, once the smaller one is cleared.')
  })

  it('pays statements in the payoff order too', () => {
    const statement = { ...facts, cardPlan: 'statement' as const, payoffOrder: 'balance' as const }
    expect(debts(statement)).toEqual([
      ['Acme Card', 50_000],
      ['Store Card', 30_000],
    ])
  })
})

describe('starter cushion', () => {
  const facts = { ...BASE, debts: [CARD, STORE_CARD], emergency: CUSHION }

  it("gives the cushion the owner's share of what is left while it fills", () => {
    const quarter = { ...facts, cushionSharePercent: 25 }
    expect(fundOf(quarter)).toBe(18_750)
    expect(debts(quarter)).toEqual([
      ['Store Card', 56_250],
      ['Acme Card', 5_000],
    ])
  })

  it('sends everything to the cards at a 0% share, and to the cushion at 100%', () => {
    expect(fundOf({ ...facts, cushionSharePercent: 0 })).toBe(0)
    expect(fundOf({ ...facts, cushionSharePercent: 100 })).toBe(75_000)
  })

  it('keeps the plan choices on the split, so a change plans it again', () => {
    const split = splitPaycheck({ ...facts, payoffOrder: 'balance', starterCushionCents: 0 })
    expect(split).toMatchObject({
      cardPlan: 'fastest',
      payoffOrder: 'balance',
      starterCushionCents: 0,
      cushionSharePercent: 50,
    })
  })
})
