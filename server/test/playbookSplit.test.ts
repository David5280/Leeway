// The paycheck split: bills, minimums and everyday spending first, then the
// budget's set-asides, a starter emergency cushion, extra toward the highest
// rate debt, the rest of the fund, goals and savings. Every name and amount
// is made up.

import { describe, expect, it } from 'vitest'
import {
  LOW_RATE_BPS,
  splitPaycheck,
  type SplitDebt,
  type SplitFacts,
} from '../src/domain/playbook/split.js'

const CARD: SplitDebt = {
  accountId: 'card-a',
  name: 'Acme Card',
  paydownCents: 200_000,
  aprBps: 2499,
  minimumDueCents: 5_000,
  dueDate: '2026-11-20',
}

const STORE_CARD: SplitDebt = {
  accountId: 'card-b',
  name: 'Store Card',
  paydownCents: 80_000,
  aprBps: 2999,
  minimumDueCents: 0,
  dueDate: null,
}

/** A $3,000 paycheck with $200 of bills, $2,000 of everyday spending and nothing else. */
const BASE: SplitFacts = {
  paycheckCents: 300_000,
  bills: [{ name: 'Phone', amountCents: 20_000, dueDate: '2026-11-18' }],
  debts: [],
  everydayCents: 200_000,
  setAsides: [],
  emergency: null,
  goals: [],
}

/** Each line as [kind, label, amount], in order. */
const shape = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.map((line) => [line.kind, line.label, line.amountCents])

/** The lines always add up to the paycheck once the musts fit. */
const sum = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.reduce((total, line) => total + line.amountCents, 0)

describe('splitPaycheck', () => {
  it('puts bills and everyday spending first, and what is left to savings', () => {
    expect(shape(BASE)).toEqual([
      ['bill', 'Phone', 20_000],
      ['everyday', 'Everyday spending', 200_000],
      ['savings', 'Savings or investing', 80_000],
    ])
    expect(splitPaycheck(BASE).shortCents).toBe(0)
    expect(sum(BASE)).toBe(300_000)
  })

  it('gives a bill its due date and a reason', () => {
    const [bill] = splitPaycheck(BASE).lines
    expect(bill).toMatchObject({ dueDate: '2026-11-18', reason: 'Due before your next payday.' })
  })

  it('says how far short the musts fall, and gives nothing else', () => {
    const facts = { ...BASE, paycheckCents: 210_000, debts: [CARD], goals: [GOAL] }
    const split = splitPaycheck(facts)
    expect(split.shortCents).toBe(15_000)
    expect(split.lines.map((line) => [line.kind, line.amountCents])).toEqual([
      ['bill', 20_000],
      ['debt', 5_000],
      ['everyday', 200_000],
    ])
  })

  it('never counts negative everyday spending', () => {
    const facts = { ...BASE, everydayCents: -5_000 }
    expect(splitPaycheck(facts).lines.find((line) => line.kind === 'everyday')?.amountCents).toBe(0)
  })

  it('pays the highest rate debt first with what is left, then the next', () => {
    const facts = { ...BASE, debts: [CARD, STORE_CARD] }
    expect(shape(facts)).toEqual([
      ['bill', 'Phone', 20_000],
      ['debt', 'Store Card', 75_000],
      ['debt', 'Acme Card', 5_000],
      ['everyday', 'Everyday spending', 200_000],
    ])
    expect(sum(facts)).toBe(300_000)
  })

  it('says why each debt gets what it gets', () => {
    const rich = { ...BASE, paycheckCents: 600_000, debts: [CARD, STORE_CARD] }
    const [store, acme] = splitPaycheck(rich).lines.filter((line) => line.kind === 'debt')
    expect(store).toMatchObject({
      accountId: 'card-b',
      amountCents: 80_000,
      minimumCents: 0,
      dueDate: null,
      reason: 'Your highest rate, at 29.99%, so each extra dollar here saves the most interest.',
    })
    expect(acme).toMatchObject({
      accountId: 'card-a',
      amountCents: 200_000,
      minimumCents: 5_000,
      dueDate: '2026-11-20',
      reason:
        'The minimum due before payday, plus extra. Your next highest rate, at 24.99%, once the costlier debt is paid off.',
    })
  })

  it('gives a debt with no extra only its minimum, and says so', () => {
    const facts = { ...BASE, paycheckCents: 225_000, debts: [CARD] }
    const [debt] = splitPaycheck(facts).lines.filter((line) => line.kind === 'debt')
    expect(debt).toMatchObject({
      amountCents: 5_000,
      reason: 'The minimum due before payday, so there is no late fee.',
    })
  })

  it('leaves a low rate or unknown rate debt to its minimum', () => {
    const car = { ...CARD, accountId: 'car', name: 'Car loan', aprBps: LOW_RATE_BPS - 1 }
    const unknown = { ...CARD, accountId: 'mystery', name: 'Mystery Card', aprBps: null }
    const lines = splitPaycheck({ ...BASE, debts: [car, unknown] }).lines
    expect(lines.filter((line) => line.kind === 'debt').map((line) => line.amountCents)).toEqual([
      5_000, 5_000,
    ])
    expect(lines.at(-1)).toMatchObject({ kind: 'savings', amountCents: 70_000 })
  })

  it('leaves out a debt with nothing due and nothing extra', () => {
    const quiet = { ...STORE_CARD, aprBps: 300 }
    expect(
      splitPaycheck({ ...BASE, debts: [quiet] }).lines.some((line) => line.kind === 'debt'),
    ).toBe(false)
  })

  it('breaks a tie in rates by the smaller balance, cleared sooner', () => {
    const small = { ...STORE_CARD, aprBps: 2499, paydownCents: 10_000 }
    const facts = { ...BASE, paycheckCents: 240_000, debts: [CARD, small] }
    const debts = splitPaycheck(facts).lines.filter((line) => line.kind === 'debt')
    expect(debts.map((line) => [line.label, line.amountCents])).toEqual([
      ['Store Card', 10_000],
      ['Acme Card', 5_000 + 5_000],
    ])
  })
})

const GOAL = { goalId: 'goal-trip', name: 'Trip', remainingCents: 50_000 }
const FUND = { goalId: 'goal-fund', starterShortCents: 30_000, shortCents: 90_000 }

describe('splitPaycheck saving', () => {
  it("takes the budget's set-asides before anything else", () => {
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
    expect(shape(facts).map(([kind]) => kind)).toEqual(['bill', 'everyday'])
  })

  it('builds a starter cushion before paying extra on debt', () => {
    const facts = { ...BASE, debts: [STORE_CARD], emergency: FUND }
    expect(shape(facts).slice(1)).toEqual([
      ['debt', 'Store Card', 50_000],
      ['everyday', 'Everyday spending', 200_000],
      ['emergency_fund', 'Emergency fund', 30_000],
    ])
    const fund = splitPaycheck(facts).lines.find((line) => line.kind === 'emergency_fund')
    expect(fund).toMatchObject({
      goalId: 'goal-fund',
      reason: expect.stringMatching(/first month/),
    })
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
      ['everyday', 'Everyday spending', 200_000],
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
    const met = { goalId: null, starterShortCents: 0, shortCents: 0 }
    expect(shape({ ...BASE, emergency: met }).map(([kind]) => kind)).toEqual([
      'bill',
      'everyday',
      'savings',
    ])
  })

  it('gives nothing to a goal once the paycheck runs out', () => {
    const facts = { ...BASE, debts: [{ ...STORE_CARD, paydownCents: 500_000 }], goals: [GOAL] }
    expect(shape(facts).some(([kind]) => kind === 'goal')).toBe(false)
  })
})
