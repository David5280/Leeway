// The drill-downs behind card interest: one card's owed times the APR,
// divided by a year's twelve months, and every card's added up.

import { describe, expect, it } from 'vitest'
import { MATH_OPS, mathSentence } from '../drill'
import { formatMoney } from '../money'
import { cardInterestDrill, cardsCostDrill } from './cardInterest'

const money = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' })

describe('cardInterestDrill', () => {
  const card = {
    name: 'Travel card',
    balanceCents: 240_000,
    aprPercent: 24.99,
    monthlyInterestCents: 4_998,
  }
  const drill = cardInterestDrill(card, 'en-US')

  it('answers with the interest a month, under the card name', () => {
    expect(drill.subtitle).toBe('Travel card')
    expect(drill.figure).toEqual({ cents: 4_998 })
  })

  it('multiplies by the APR and divides by 12, rather than listing them side by side', () => {
    expect(drill.math.terms.map((term) => term.op && MATH_OPS[term.op].sign)).toEqual([
      undefined,
      '×',
      '÷',
    ])
    expect(mathSentence(drill.math, money)).toBe(
      'Interest a month, about $50 = Owed $2,400 times APR 24.99% divided by A year 12 months',
    )
  })

  it("writes the APR as the owner's locale does", () => {
    const german = cardInterestDrill(card, 'de-DE')
    expect(german.math.terms[1]).toMatchObject({ label: 'APR', value: { text: '24,99\u00a0%' } })
  })

  it("says it is an estimate, that paying in full costs none, and that promos aren't tracked", () => {
    expect(drill.math.note).toMatch(/estimate/)
    expect(drill.math.note).toMatch(/in full by the due date usually costs no interest/)
    expect(drill.math.note).toMatch(/Promo rates and when they end aren't tracked/)
  })
})

describe('cardsCostDrill', () => {
  const travel = {
    id: 't',
    name: 'Travel card',
    balanceCents: 240_000,
    aprPercent: 24.99,
    monthlyInterestCents: 4_998,
  }
  const store = {
    id: 's',
    name: 'Store card',
    balanceCents: 60_000,
    aprPercent: 30,
    monthlyInterestCents: 1_500,
  }
  const fresh = {
    id: 'f',
    name: 'New card',
    balanceCents: 10_000,
    aprPercent: null,
    monthlyInterestCents: null,
  }

  it("adds each card's interest a month up to the total", () => {
    const drill = cardsCostDrill(
      { cards: [travel, store], monthlyInterestCents: 6_498, missingApr: 0 },
      'en-US',
      money,
    )
    expect(drill.figure).toEqual({ cents: 6_498 })
    expect(mathSentence(drill.math, money)).toBe(
      'Interest a month, about $65 = Travel card $50 plus Store card $15',
    )
    expect(drill.items!.rows.map((row) => row.detail)).toEqual([
      '$2,400 owed at 24.99%',
      '$600 owed at 30%',
    ])
    expect(drill.math.note).not.toMatch(/no APR yet/)
  })

  it('lists a card with no APR yet but leaves it out of the sum, and says so', () => {
    const one = cardsCostDrill(
      { cards: [travel, fresh], monthlyInterestCents: 4_998, missingApr: 1 },
      'en-US',
      money,
    )
    expect(one.math.terms).toHaveLength(1)
    expect(one.items!.rows[1]).toMatchObject({
      detail: '$100 owed, no APR yet',
      value: { cents: 0 },
    })
    expect(one.math.note).toMatch(/One card has no APR yet, so it is left out\.$/)
    const two = cardsCostDrill(
      { cards: [travel, fresh, { ...fresh, id: 'g' }], monthlyInterestCents: 4_998, missingApr: 2 },
      'en-US',
      money,
    )
    expect(two.math.note).toMatch(/2 cards have no APR yet, so they are left out\.$/)
  })
})
