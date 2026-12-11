// How the paycheck split pays cards beyond their minimums, by the owner's
// card plan: pay down fastest (a starter cushion and the highest rate card
// share what is left), pay each statement, or minimums only. Every name and
// amount is made up.

import { describe, expect, it } from 'vitest'
import {
  LOW_RATE_BPS,
  splitPaycheck,
  type SplitDebt,
  type SplitFacts,
} from '../src/domain/playbook/split.js'
import { interestOnBalance } from '../src/domain/cardInterest.js'
import { byRate, debtReason } from '../src/domain/playbook/splitCards.js'
import { BASE, CARD, STORE_CARD } from './fixtures/split.js'

/** The starter cushion short $1,000 and the fund short $3,000. */
const CUSHION: SplitFacts['emergency'] = {
  goalId: 'goal-fund',
  starterShortCents: 100_000,
  shortCents: 300_000,
  homed: true,
}

/** [label, amount] of each debt line, in order. */
const debts = (facts: SplitFacts) =>
  splitPaycheck(facts)
    .lines.filter((line) => line.kind === 'debt')
    .map((line) => [line.label, line.amountCents])

const fundOf = (facts: SplitFacts) =>
  splitPaycheck(facts).lines.find((line) => line.kind === 'emergency_fund')?.amountCents ?? 0

describe('pay down fastest', () => {
  it('splits what is left half to the cushion and half to the highest rate card', () => {
    // $750 left after the musts, Acme's $50 minimum among them.
    const facts = { ...BASE, debts: [CARD, STORE_CARD], emergency: CUSHION }
    expect(debts(facts)).toEqual([
      ['Store Card', 37_500],
      ['Acme Card', 5_000],
    ])
    expect(fundOf(facts)).toBe(37_500)
  })

  it('gives the cushion more when the cards need less than half', () => {
    const small = { ...STORE_CARD, paydownCents: 10_000 }
    const facts = { ...BASE, debts: [small], emergency: CUSHION }
    expect(debts(facts)).toEqual([['Store Card', 10_000]])
    expect(fundOf(facts)).toBe(70_000)
  })

  it('sends every dollar to the cards once the cushion is full', () => {
    const facts = { ...BASE, paycheckCents: 600_000, debts: [CARD, STORE_CARD] }
    expect(debts(facts)).toEqual([
      ['Store Card', 80_000],
      ['Acme Card', 200_000],
    ])
  })

  it('says why each card gets what it gets, and what the extra saves', () => {
    const facts = { ...BASE, paycheckCents: 600_000, debts: [CARD, STORE_CARD] }
    const [store, acme] = splitPaycheck(facts).lines.filter((line) => line.kind === 'debt')
    expect(store).toMatchObject({
      accountId: 'card-b',
      minimumCents: 0,
      dueDate: '2026-12-02',
      interestSavedCents: interestOnBalance(80_000, 2999),
      // What the whole debt costs a month, before this paycheck pays any of it.
      interestCents: interestOnBalance(80_000, 2999),
      reason: 'Your highest rate, at 29.99%, so each extra dollar here saves the most interest.',
    })
    expect(acme).toMatchObject({
      minimumCents: 5_000,
      dueDate: '2026-11-20',
      interestSavedCents: interestOnBalance(195_000, 2499),
      interestCents: interestOnBalance(200_000, 2499),
      reason:
        "The minimum due before payday, so there's no late fee. Your next highest rate, at 24.99%, once the costlier debt is covered.",
    })
  })

  it('leaves a low rate or unknown rate debt to its minimum', () => {
    const car = { ...CARD, accountId: 'car', name: 'Car loan', aprBps: LOW_RATE_BPS - 1 }
    const unknown = { ...CARD, accountId: 'mystery', name: 'Mystery Card', aprBps: null }
    const lines = splitPaycheck({ ...BASE, debts: [unknown, car] }).lines
    expect(lines.filter((line) => line.kind === 'debt').map((line) => line.label)).toEqual([
      'Car loan',
      'Mystery Card',
    ])
    expect(lines.filter((line) => line.kind === 'debt').map((line) => line.amountCents)).toEqual([
      5_000, 5_000,
    ])
    expect(lines.at(-1)).toMatchObject({ kind: 'savings', amountCents: 70_000 })
  })

  it('breaks a tie in rates by the smaller balance, cleared sooner', () => {
    const small = { ...STORE_CARD, aprBps: 2499, paydownCents: 10_000 }
    const facts = { ...BASE, paycheckCents: 240_000, debts: [CARD, small] }
    expect(debts(facts)).toEqual([
      ['Store Card', 10_000],
      ['Acme Card', 5_000 + 5_000],
    ])
  })
})

describe('every card shows', () => {
  it('shows a card whose minimum comes after payday at $0, with its due date', () => {
    const facts = { ...BASE, paycheckCents: 225_000, debts: [CARD, STORE_CARD] }
    const store = splitPaycheck(facts).lines.find((line) => line.label === 'Store Card')
    expect(store).toMatchObject({
      amountCents: 0,
      dueDate: '2026-12-02',
      reason: 'Its minimum comes due after your next payday.',
    })
  })

  it('gives a card with no extra only its minimum, and says so', () => {
    const facts = { ...BASE, paycheckCents: 225_000, debts: [CARD] }
    expect(splitPaycheck(facts).lines.find((line) => line.kind === 'debt')).toMatchObject({
      amountCents: 5_000,
      interestSavedCents: 0,
      reason: "The minimum due before payday, so there's no late fee.",
    })
  })

  it('shows a card that owes a statement but nothing now as nothing needed', () => {
    const free: SplitDebt = { ...STORE_CARD, paydownCents: 0, minimumCents: 0, dueDate: null }
    expect(splitPaycheck({ ...BASE, debts: [free] }).lines[1]).toMatchObject({
      kind: 'debt',
      amountCents: 0,
      reason: 'Nothing needed this paycheck.',
    })
  })

  it('leaves out a card that owes nothing at all', () => {
    const paid: SplitDebt = {
      ...STORE_CARD,
      paydownCents: 0,
      statementCents: 0,
      minimumCents: 0,
      dueDate: null,
    }
    expect(debts({ ...BASE, debts: [paid] })).toEqual([])
  })
})

describe('pay statement balance', () => {
  it('pays each statement highest rate first, then shares the rest as fastest does', () => {
    const facts: SplitFacts = {
      ...BASE,
      paycheckCents: 450_000,
      cardPlan: 'statement',
      debts: [CARD, { ...STORE_CARD, paydownCents: 100_000 }],
      emergency: CUSHION,
    }
    // $2,250 left after the musts: Store's $800 statement, then $1,450 of
    // Acme's $1,950 beyond its minimum, so nothing is left for the cushion.
    expect(debts(facts)).toEqual([
      ['Store Card', 80_000],
      ['Acme Card', 150_000],
    ])
    expect(fundOf(facts)).toBe(0)
  })

  it('pays a whole statement before part of a bigger one at a higher rate', () => {
    const facts: SplitFacts = {
      ...BASE,
      paycheckCents: 450_000,
      cardPlan: 'statement',
      debts: [CARD, { ...STORE_CARD, statementCents: 300_000, paydownCents: 300_000 }],
      emergency: CUSHION,
    }
    // $2,250 left after the musts: Store's $3,000 statement cannot be paid in
    // full, Acme's can ($1,950 beyond its minimum), and Store gets the $300 left.
    expect(debts(facts)).toEqual([
      ['Store Card', 30_000],
      ['Acme Card', 200_000],
    ])
    expect(fundOf(facts)).toBe(0)
  })

  it('says a statement payment stops interest on it', () => {
    const noInterest = { ...STORE_CARD, paydownCents: 0 }
    const facts: SplitFacts = { ...BASE, cardPlan: 'statement', debts: [noInterest] }
    expect(splitPaycheck(facts).lines[1]).toMatchObject({
      amountCents: 80_000,
      reason: 'Pays off the statement balance, so no interest is charged on it.',
    })
  })
})

describe('minimums only', () => {
  it('pays only the minimums and saves the rest', () => {
    const facts: SplitFacts = {
      ...BASE,
      cardPlan: 'minimums',
      debts: [CARD, STORE_CARD],
      emergency: CUSHION,
    }
    expect(debts(facts)).toEqual([
      ['Store Card', 0],
      ['Acme Card', 5_000],
    ])
    expect(fundOf(facts)).toBe(75_000)
  })
})

describe('card helpers', () => {
  it('puts an unknown rate last', () => {
    const unknown = { ...CARD, aprBps: null }
    expect([unknown, STORE_CARD].sort(byRate).map((debt) => debt.name)).toEqual([
      'Store Card',
      'Acme Card',
    ])
  })

  it('works out a month of interest from a yearly rate', () => {
    expect(interestOnBalance(120_000, 2400)).toBe(2_400)
    expect(interestOnBalance(120_000, null)).toBe(0)
  })

  it('says the minimum and the statement together', () => {
    // $50 minimum plus $1,950 clears Acme's $2,000 statement.
    expect(debtReason(CARD, 195_000, 0, -1, 'rate')).toBe(
      "The minimum due before payday, so there's no late fee. Pays off the statement balance, so no interest is charged on it.",
    )
  })

  it('says so when the money covers only part of the statement', () => {
    // $50 minimum plus $100 leaves $1,850 of Acme's statement unpaid.
    expect(debtReason(CARD, 10_000, 0, -1, 'rate')).toBe(
      "The minimum due before payday, so there's no late fee. All that's left for the statement balance. What stays unpaid is charged interest.",
    )
  })
})
