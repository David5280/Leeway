// How the paycheck split pays cards beyond their minimums, by the owner's
// card plan: split (a starter cushion and the highest rate card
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
import { byRate, debtReason, type CardChoice } from '../src/domain/playbook/splitCards.js'
import { BASE, CARD, CHOICE, STORE_CARD } from './fixtures/split.js'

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

describe('split with savings', () => {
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
      reason: 'Your highest rate, 29.99%, so extra saves the most here.',
    })
    expect(acme).toMatchObject({
      minimumCents: 5_000,
      dueDate: '2026-11-20',
      interestSavedCents: interestOnBalance(195_000, 2499),
      interestCents: interestOnBalance(200_000, 2499),
      reason: 'Your next highest rate, 24.99%.',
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
      reason: 'Nothing is left for it this paycheck.',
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

  it('shows a card that charges no interest as needing nothing extra', () => {
    const free: SplitDebt = { ...STORE_CARD, paydownCents: 0, minimumCents: 0, dueDate: null }
    expect(splitPaycheck({ ...BASE, debts: [free] }).lines[1]).toMatchObject({
      kind: 'debt',
      amountCents: 0,
      reason: 'It charges no interest now, so nothing extra is needed.',
    })
  })

  describe('a statement still free of interest', () => {
    const free: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }
    // $800 is left after the musts, and the cushion is short.
    const facts: SplitFacts = {
      ...BASE,
      debts: [CARD, free],
      emergency: CUSHION,
    }
    const linesOf = (changes: Partial<SplitFacts> = {}) =>
      new Map(splitPaycheck({ ...facts, ...changes }).lines.map((l) => [l.label, l]))

    it('is paid whole before the cushion and the card that charges already', () => {
      const lines = linesOf({ paycheckCents: 310_000 })
      expect(lines.get('Store Card')).toMatchObject({
        amountCents: 80_000,
        reason: 'Pays off the statement, so it costs no interest.',
      })
      // What is left, $50 beyond the other card's minimum, is shared as split does.
      expect(lines.get('Emergency fund')?.amountCents).toBe(2_500)
      expect(lines.get('Acme Card')?.amountCents).toBe(7_500)
    })

    it('takes its turn by rate when there is too little to clear it', () => {
      // $750 beyond the other card's minimum: half to the cushion, half to the higher rate.
      const lines = linesOf()
      expect(lines.get('Emergency fund')?.amountCents).toBe(37_500)
      expect(lines.get('Acme Card')?.amountCents).toBe(5_000)
      expect(lines.get('Store Card')).toMatchObject({
        amountCents: 37_500,
        reason:
          'Part of the statement. What stays unpaid is charged interest, and so is each new purchase.',
      })
    })

    it('waits behind a card that charges a higher rate', () => {
      const debts = [CARD, { ...free, aprBps: 1_999 }]
      expect(linesOf({ debts }).get('Store Card')).toMatchObject({
        amountCents: 0,
        reason: 'Nothing is left for it this paycheck.',
      })
    })

    it('gets its minimum alone when the owner chose minimums', () => {
      expect(
        linesOf({ cardPlan: 'minimums', paycheckCents: 400_000 }).get('Store Card'),
      ).toMatchObject({ amountCents: 0, reason: 'Nothing is due on it before your next payday.' })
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
  it('pays each statement highest rate first, then shares the rest as split does', () => {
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
      reason: 'Pays off the statement, so it costs no interest.',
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

  describe('why a card gets its amount', () => {
    const why = (
      debt: Partial<SplitDebt>,
      amountCents: number,
      choice: Partial<CardChoice> = {},
      rank = 0,
    ) => debtReason({ ...CARD, ...debt }, amountCents, { ...CHOICE, ...choice }, rank)
    const STATEMENT = { cardPlan: 'statement' } as const

    it('says a statement is paid off, or only in part', () => {
      // Acme's statement is $2,000, its $50 minimum included.
      expect(why({}, 200_000, STATEMENT)).toBe('Pays off the statement, so it costs no interest.')
      expect(why({}, 15_000, STATEMENT)).toBe(
        "All that's left goes here. What stays unpaid is charged interest, and so is each new purchase.",
      )
    })

    it('says which place in the payoff order earned the extra', () => {
      expect(why({}, 20_000)).toBe('Your highest rate, 24.99%, so extra saves the most here.')
      expect(why({}, 20_000, {}, 1)).toBe('Your next highest rate, 24.99%.')
      expect(why({}, 20_000, { payoffOrder: 'balance' })).toBe(
        'Your smallest balance, so it is cleared soonest.',
      )
    })

    it('says a minimum is only that', () => {
      expect(why({}, 5_000, STATEMENT)).toBe(
        "The minimum due before payday, so there's no late fee.",
      )
    })

    it.each([
      [
        'the money ran out',
        { minimumDueCents: 0 },
        STATEMENT,
        'Nothing is left for it this paycheck.',
      ],
      [
        'the plan pays only minimums',
        { minimumDueCents: 0 },
        { cardPlan: 'minimums' },
        'Nothing is due on it before your next payday.',
      ],
      [
        'its rate is not known',
        { minimumDueCents: 0, aprBps: null },
        {},
        'Add its interest rate, and it can get extra too.',
      ],
      [
        'its rate is low',
        { minimumDueCents: 0, aprBps: 399 },
        {},
        'Its rate is low, so extra does more elsewhere.',
      ],
    ] as const)('says why it gets nothing when %s', (_, debt, choice, words) => {
      expect(why(debt, 0, choice)).toBe(words)
    })
  })
})
