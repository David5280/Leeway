// What keeps a card charging interest: the part carried over from its last
// statement, and when that stops.

import { describe, expect, it } from 'vitest'
import { carriedById, carriedPart, carriedWords, stopsWords } from './carriedText'

const exact = (cents: number) => `$${(cents / 100).toFixed(2)}`

describe('carriedText', () => {
  it('reads what each card carried, and nothing before the plans are read', () => {
    const plans = { debts: [{ id: 'a', carriedCents: 500 }] } as Parameters<typeof carriedById>[0]
    expect(carriedById(plans)).toEqual(new Map([['a', 500]]))
    expect(carriedById(undefined).size).toBe(0)
  })

  it('shades the carried part of a balance, never past all of it', () => {
    expect(carriedPart(2_500, 10_000)).toBe(0.25)
    expect(carriedPart(12_000, 10_000)).toBe(1)
    expect(carriedPart(500, 0)).toBe(0)
  })

  it('says why a card charges interest, or that it need not', () => {
    expect(carriedWords(undefined, exact)).toBeNull()
    expect(carriedWords(0, exact)).toBe(
      'Nothing carried over, so paying each statement in full charges no interest.',
    )
    expect(carriedWords(293_754, exact)).toBe(
      '$2937.54 carried over from the last statement, so new charges pay interest too.',
    )
  })

  it('says when the interest stops only with something carried and a date to give', () => {
    const carried = new Map([
      ['a', 0],
      ['b', 100],
    ])
    expect(stopsWords(carried, 'Mar 2027')).toBe(
      'It stops about Mar 2027 on your plan, if new charges are paid off each month.',
    )
    expect(stopsWords(carried, null)).toBeNull()
    expect(stopsWords(new Map([['a', 0]]), 'Mar 2027')).toBeNull()
  })
})
