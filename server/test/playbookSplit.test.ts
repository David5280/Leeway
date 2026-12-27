// The paycheck split: bills, minimums and essentials first, then fun money,
// the budget's set-asides, the cards and a starter cushion (by the card plan,
// covered in playbookSplitCards.test.ts), the rest of the fund, goals and
// savings. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import {
  splitPaycheck,
  SPLIT_VERSION,
  type SplitDebt,
  type SplitFacts,
} from '../src/domain/playbook/split.js'
import { BASE, CARD, STORE_CARD } from './fixtures/split.js'

/** Each line as [kind, label, amount], in order. */
const shape = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.map((line) => [line.kind, line.label, line.amountCents])

/** The lines always add up to the paycheck once the musts fit. */
const sum = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.reduce((total, line) => total + line.amountCents, 0)

const BUDGETS: SplitFacts['spending'] = {
  essentialsCents: 150_000,
  funCents: 50_000,
  funCategoryIds: ['cat-dining'],
  fromBudgets: true,
  interestCents: 0,
}

describe('splitPaycheck', () => {
  it('puts bills and essentials first, and what is left to savings', () => {
    expect(shape(BASE)).toEqual([
      ['bill', 'Phone', 20_000],
      ['essentials', 'Essentials', 200_000],
      ['savings', 'Savings or investing', 80_000],
    ])
    expect(splitPaycheck(BASE).shortCents).toBe(0)
    expect(sum(BASE)).toBe(300_000)
  })

  it('keeps what a later paycheck needs before anything goes to cards or savings', () => {
    const keepAhead = { cents: 30_000, payday: '2026-12-11' }
    const facts: SplitFacts = { ...BASE, debts: [CARD], keepAhead }
    expect(shape(facts)).toEqual([
      ['bill', 'Phone', 20_000],
      ['next_bills', 'Kept for a later paycheck', 30_000],
      ['debt', 'Acme Card', 50_000],
      ['essentials', 'Essentials', 200_000],
    ])
    expect(splitPaycheck(facts).lines[1]).toMatchObject({ forPayday: '2026-12-11', dueDate: null })
    expect(sum(facts)).toBe(300_000)
  })

  it('clears a statement still free of interest before it keeps anything', () => {
    // $1,000 is left after the musts, and the statement takes $800 of it.
    const free = { ...STORE_CARD, paydownCents: 0, startsCharging: true }
    const keepAhead = { cents: 50_000, payday: '2026-12-11' }
    const facts: SplitFacts = { ...BASE, paycheckCents: 320_000, debts: [free], keepAhead }
    const amounts = Object.fromEntries(shape(facts).map(([kind, , cents]) => [kind, cents]))
    expect(amounts).toMatchObject({ debt: 80_000, next_bills: 20_000 })
    // Too little to clear it whole, so it waits its turn like any other debt.
    const less = shape({ ...facts, paycheckCents: 290_000 })
    expect(less).toContainEqual(['next_bills', 'Kept for a later paycheck', 50_000])
  })

  it('pays a minimum that asks for more than a 0% plan leaves the statement needing', () => {
    const planned: SplitDebt = {
      ...{ ...CARD, paydownCents: 0, startsCharging: true, laterCents: 90_000 },
      ...{ statementCents: 4_000, minimumCents: 5_000, minimumDueCents: 5_000 },
    }
    const facts: SplitFacts = { ...BASE, debts: [planned] }
    expect(shape(facts)).toContainEqual(['debt', 'Acme Card', 5_000])
    expect(sum(facts)).toBe(300_000)
  })

  it('keeps no more for it than this paycheck leaves, and nothing when it is short itself', () => {
    const keepAhead = { cents: 95_000, payday: '2026-12-11' }
    expect(shape({ ...BASE, keepAhead })).toContainEqual([
      'next_bills',
      'Kept for a later paycheck',
      80_000,
    ])
    const short = shape({ ...BASE, paycheckCents: 210_000, keepAhead })
    expect(short.map(([kind]) => kind)).not.toContain('next_bills')
  })

  it('says which version and card plan it was worked out by', () => {
    const facts: SplitFacts = { ...BASE, cardPlan: 'minimums', spending: BUDGETS }
    expect(splitPaycheck(facts)).toMatchObject({
      version: SPLIT_VERSION,
      cardPlan: 'minimums',
      funCategoryIds: ['cat-dining'],
    })
  })

  it('gives a bill its due date and a reason', () => {
    const [bill] = splitPaycheck(BASE).lines
    expect(bill).toMatchObject({ dueDate: '2026-11-18', reason: 'Due before your next payday.' })
  })

  it('says essentials come from usual spending without budgets', () => {
    const essentials = splitPaycheck(BASE).lines.find((line) => line.kind === 'essentials')
    expect(essentials?.reason).toMatch(/usually spend/)
  })

  it('gives fun money its budget before anything is saved, and says so', () => {
    const facts: SplitFacts = { ...BASE, spending: BUDGETS }
    expect(shape(facts)).toEqual([
      ['bill', 'Phone', 20_000],
      ['essentials', 'Essentials', 150_000],
      ['fun', 'Fun money', 50_000],
      ['savings', 'Savings or investing', 80_000],
    ])
    const lines = splitPaycheck(facts).lines
    expect(lines.find((line) => line.kind === 'essentials')?.reason).toMatch(/essential budgets/)
    expect(lines.find((line) => line.kind === 'fun')?.reason).toMatch(/other budgets allow/)
  })

  it('gives fun money only what is left after the musts', () => {
    const facts: SplitFacts = { ...BASE, paycheckCents: 190_000, spending: BUDGETS }
    expect(splitPaycheck(facts).lines.find((line) => line.kind === 'fun')?.amountCents).toBe(20_000)
  })

  it('says how far short the musts fall, and gives nothing else', () => {
    const facts: SplitFacts = {
      ...BASE,
      paycheckCents: 160_000,
      spending: BUDGETS,
      debts: [CARD, STORE_CARD],
    }
    const split = splitPaycheck(facts)
    expect(split.shortCents).toBe(15_000)
    expect(shape(facts)).toEqual([
      ['bill', 'Phone', 20_000],
      ['debt', 'Store Card', 0],
      ['debt', 'Acme Card', 5_000],
      ['essentials', 'Essentials', 150_000],
      ['fun', 'Fun money', 0],
    ])
    expect(split.lines.at(-1)?.reason).toMatch(/Nothing is left for fun/)
  })

  it('never counts negative essentials', () => {
    const facts = { ...BASE, spending: { ...BASE.spending, essentialsCents: -5_000 } }
    const essentials = splitPaycheck(facts).lines.find((line) => line.kind === 'essentials')
    expect(essentials?.amountCents).toBe(0)
  })
})

const GOAL = { goalId: 'goal-trip', name: 'Trip', remainingCents: 50_000 }
const FUND = { goalId: 'goal-fund', starterShortCents: 30_000, shortCents: 90_000, homed: true }

describe('splitPaycheck saving', () => {
  it("takes the budget's set-asides before the cards", () => {
    const facts: SplitFacts = {
      ...BASE,
      debts: [STORE_CARD],
      setAsides: [
        { goalId: 'goal-trip', name: 'Trip', amountCents: 10_000, kind: 'set_aside' },
        { goalId: 'fund-tires', name: 'Tires', amountCents: 5_000, kind: 'sinking_fund' },
      ],
    }
    const lines = splitPaycheck(facts).lines
    expect(lines.filter((line) => line.kind === 'set_aside')).toMatchObject([
      {
        label: 'Trip',
        amountCents: 10_000,
        goalId: 'goal-trip',
        reason: expect.stringMatching(/budget holds back/),
      },
      {
        label: 'Tires',
        amountCents: 5_000,
        goalId: 'fund-tires',
        reason: expect.stringMatching(/set aside for it/),
      },
    ])
    expect(lines.find((line) => line.kind === 'debt')?.amountCents).toBe(65_000)
  })

  it('skips a set-aside the paycheck cannot reach', () => {
    const facts: SplitFacts = {
      ...BASE,
      paycheckCents: 220_000,
      setAsides: [{ goalId: 'goal-trip', name: 'Trip', amountCents: 10_000, kind: 'set_aside' }],
    }
    expect(shape(facts).map(([kind]) => kind)).toEqual(['bill', 'essentials'])
  })

  it('calls a fund line of only the starter safety fund that', () => {
    const facts = { ...BASE, emergency: FUND }
    const fund = splitPaycheck({ ...facts, paycheckCents: 250_000 }).lines.at(-1)
    expect(fund).toMatchObject({
      kind: 'emergency_fund',
      amountCents: 30_000,
      goalId: 'goal-fund',
      reason: expect.stringMatching(/starter safety fund/),
    })
  })

  it('says where the fund should go while no account holds it', () => {
    const facts = { ...BASE, emergency: { ...FUND, homed: false } }
    const fund = splitPaycheck({ ...facts, paycheckCents: 250_000 }).lines.at(-1)
    expect(fund?.reason).toBe(
      'Keep it apart from spending money: link a savings account and move it there.',
    )
  })

  it('fills the rest of the fund once costly debt is covered, then goals, then savings', () => {
    const facts = {
      ...BASE,
      paycheckCents: 500_000,
      debts: [STORE_CARD],
      emergency: FUND,
      goals: [GOAL],
    }
    expect(shape(facts).slice(1)).toEqual([
      ['debt', 'Store Card', 80_000],
      ['essentials', 'Essentials', 200_000],
      ['emergency_fund', 'Emergency fund', 90_000],
      ['goal', 'Trip', 50_000],
      ['savings', 'Savings or investing', 60_000],
    ])
    const fund = splitPaycheck(facts).lines.find((line) => line.kind === 'emergency_fund')
    expect(fund?.reason).toBe('Building your emergency fund toward its target.')
    expect(sum(facts)).toBe(500_000)
  })

  it('counts what the budget already holds for the fund and a goal', () => {
    const facts: SplitFacts = {
      ...BASE,
      paycheckCents: 500_000,
      emergency: FUND,
      goals: [GOAL],
      setAsides: [
        { goalId: 'goal-fund', name: 'Emergency fund', amountCents: 20_000, kind: 'set_aside' },
        { goalId: 'goal-trip', name: 'Trip', amountCents: 50_000, kind: 'set_aside' },
      ],
    }
    expect(shape(facts).slice(2)).toEqual([
      ['set_aside', 'Emergency fund', 20_000],
      ['set_aside', 'Trip', 50_000],
      ['emergency_fund', 'Emergency fund', 70_000],
      ['savings', 'Savings or investing', 140_000],
    ])
  })

  it('leaves out an emergency fund that is already met', () => {
    expect(shape(BASE).some(([kind]) => kind === 'emergency_fund')).toBe(false)
  })

  it('gives nothing to a goal once the paycheck runs out', () => {
    const facts = { ...BASE, debts: [{ ...STORE_CARD, paydownCents: 500_000 }], goals: [GOAL] }
    expect(shape(facts).some(([kind]) => kind === 'goal')).toBe(false)
  })
})

describe('splitPaycheck with cash already in checking', () => {
  it('plans the cash carried in with the paycheck', () => {
    const facts = { ...BASE, carriedCents: 50_000 }
    const split = splitPaycheck(facts)
    expect(split).toMatchObject({ paycheckCents: 300_000, carriedCents: 50_000 })
    expect(sum(facts)).toBe(350_000)
  })

  it('takes an overdraft out first, and says what is short', () => {
    // $2,200 of musts against a $3,000 paycheck less $1,000 overdrawn.
    expect(splitPaycheck({ ...BASE, carriedCents: -100_000 }).shortCents).toBe(20_000)
  })
})
