// The words and bar widths for why each card gets its amount, and the math
// sheet behind them.

import { describe, expect, it } from 'vitest'
import { cardSharesDrill } from '../../../lib/drills/cardShares'
import { CLEARED, LATE, PAID, PART } from '../../../test/cardShares'
import { SPLIT } from '../../../test/playbook'
import {
  cardsPercent,
  coversWords,
  orderWords,
  paidPercent,
  savesWords,
  takenBefore,
  toCardsCents,
  type CardShare,
} from './cardSharesText'

const exact = (cents: number) => `$${(cents / 100).toFixed(2)}`
const money = (cents: number) => `$${Math.round(cents / 100)}`

describe('the count down to the cards', () => {
  it('takes each other job off the money to plan, down to what the cards get', () => {
    const steps = takenBefore(SPLIT)
    expect(steps.map((step) => [step.label, step.cents])).toEqual([
      ['Bills', 126_000],
      ['Essentials', 40_000],
      ['Fun money', 10_000],
      ['Saving', 14_000],
    ])
    const taken = steps.reduce((sum, step) => sum + step.cents, 0)
    expect(SPLIT.paycheckCents - taken).toBe(toCardsCents(SPLIT))
  })

  it('starts each bar where the money left after it ends, the cards last', () => {
    const steps = takenBefore(SPLIT)
    // $2,100 less $1,260 of bills leaves $840, which is 40%.
    expect(steps[0]).toMatchObject({ startPercent: 40, widthPercent: 60 })
    expect(steps.at(-1)!.startPercent).toBeCloseTo(cardsPercent(SPLIT))
  })

  it('counts the cash already in checking, and never draws outside the track', () => {
    const more = { ...SPLIT, carriedCents: 210_000 }
    expect(takenBefore(more)[0]).toMatchObject({ startPercent: 70, widthPercent: 30 })
    for (const step of takenBefore({ ...SPLIT, paycheckCents: 100_000 })) {
      expect(step.startPercent).toBeGreaterThanOrEqual(0)
      expect(step.startPercent + step.widthPercent).toBeLessThanOrEqual(100)
    }
  })
})

describe('one card', () => {
  const covers = (card: CardShare) => coversWords(card, exact, (date) => date)

  it('says how much of what it owed is covered', () => {
    expect(covers(CLEARED)).toBe('All of the $50.00 statement it had when this was planned.')
    expect(covers(PART)).toBe(
      '$150.00 of the $600.00 statement it had when this was planned, so $450.00 stays on it.',
    )
    expect(covers({ ...PART, onStatement: false })).toMatch(/of the \$600.00 balance/)
    expect([CLEARED, PART, PAID].map(paidPercent)).toEqual([100, 25, 0])
  })

  it('says what a card paid nothing owes, and when, if it owes anything', () => {
    expect(covers(LATE)).toBe('Its statement is $800.00, due 2026-10-28.')
    expect(covers({ ...LATE, dueDate: null })).toBe('Its statement is $800.00.')
    expect(covers(PAID)).toBeNull()
  })

  it('says what it saves only when that is a dollar or so', () => {
    expect(savesWords(PART, money)).toBe('Saves about $3 a month in interest.')
    expect(savesWords({ ...PART, interestSavedCents: 49 }, money)).toBeNull()
  })
})

describe('orderWords', () => {
  const words = (cardPlan: typeof SPLIT.cardPlan, payoffOrder: typeof SPLIT.payoffOrder = 'rate') =>
    orderWords({ cardPlan, payoffOrder }, 2)

  it('says why one card comes first, by the plan the owner picked', () => {
    expect(words('statement')).toBe(
      'Statements you can pay off whole go first, even at a lower rate, because that stops their interest. The rest goes to your highest rate.',
    )
    expect(words('statement', 'balance')).toMatch(/The rest goes to your smallest balance\.$/)
    expect(words('split')).toMatch(/highest rate first, because that saves the most interest/)
    expect(words('split', 'balance')).toMatch(/smallest balance first/)
    expect(words('minimums')).toBe('Your plan pays each card only its minimum.')
  })

  it('says nothing of order with one card', () => {
    expect(orderWords(SPLIT, 1)).toBeNull()
  })
})

describe('cardSharesDrill', () => {
  it('takes every other job off the paycheck, and lists each card with its reason', () => {
    const drill = cardSharesDrill(SPLIT, [CLEARED, PART])
    expect(drill.math?.terms.map((term) => [term.label, term.op])).toEqual([
      ['Paycheck', undefined],
      ['bills', 'minus'],
      ['essentials', 'minus'],
      ['fun money', 'minus'],
      ['saving', 'minus'],
    ])
    expect(drill.math?.result.value).toMatchObject({ cents: 20_000 })
    // To the cent, so the terms add up to the result.
    for (const term of drill.math!.terms) expect(term.value).toMatchObject({ precision: 'cents' })
    expect(drill.items?.rows.map((row) => row.detail)).toEqual([CLEARED.reason, PART.reason])
  })

  it('adds the cards up instead when the musts outrun the money', () => {
    const drill = cardSharesDrill({ ...SPLIT, shortCents: 5_000 }, [CLEARED, PART])
    expect(drill.math?.terms.map((term) => [term.label, term.op])).toEqual([
      ['Store Card', undefined],
      ['Acme Card', 'plus'],
    ])
  })
})
