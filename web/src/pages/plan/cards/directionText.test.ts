// The words for whether the cards are going down, and the math sheet behind
// them.

import { describe, expect, it } from 'vitest'
import { cardDirectionDrill } from '../../../lib/drills/cardDirection'
import { cardDirection } from '../../../test/cardDirection'
import { dateWords, largestFlow, movedCents, roomWords, wayOf } from './directionText'

const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`
const direction = cardDirection()

/** The words for the fixture's room with these fields changed. */
const words = (fields: Partial<NonNullable<typeof direction.room>>) =>
  roomWords({ ...direction.room!, ...fields }, 'en-US', money)

describe('roomWords', () => {
  it('says what can still go on them this paycheck, rounded down so it never promises too much', () => {
    expect(words({ roomCents: 57_999 })).toBe(
      'This paycheck pays them $900, and $300 went on so far. Keep new charges under about $570 until Nov 27 and they go down.',
    )
  })

  it('says what to pay once more went on than this paycheck pays', () => {
    expect(words({ chargedCents: 120_000, roomCents: -32_500 })).toBe(
      'This paycheck pays them $900, and $1,200 went on so far. Pay about $325 more by Nov 27 to stop them going up.',
    )
  })

  it('looks to the next paycheck just before it lands', () => {
    const next = { next: true, payday: '2026-11-27', until: '2026-12-11', chargedCents: 0 }
    expect(words({ ...next, roomCents: 87_500 })).toBe(
      'Your Nov 27 paycheck pays them $900. Put less than about $870 on them by Dec 11 and they go down, even after interest.',
    )
    expect(words({ ...next, paysCents: 2_000, roomCents: -500 })).toBe(
      'Your Nov 27 paycheck pays them $20. Interest takes all of that, so pay more to bring them down.',
    )
  })
})

describe('the figures', () => {
  it('names which way the cards moved, over all and in one paycheck', () => {
    expect([wayOf(5), wayOf(-5), wayOf(0)]).toEqual(['up', 'down', 'level'])
    expect(direction.periods.map(movedCents)).toEqual([100_000, -80_000, 30_000])
  })

  it('draws every bar against the largest, even with nothing charged or paid', () => {
    expect(largestFlow(direction.periods)).toBe(130_000)
    expect(largestFlow([{ ...direction.periods[0]!, chargedCents: 0 }])).toBe(1)
  })

  it('questions the payoff date only while the cards go up', () => {
    expect(dateWords(100, 'Apr 2027')).toBe(
      'The Apr 2027 payoff date only holds once new charges are paid off too.',
    )
    expect(dateWords(-100, 'Apr 2027')).toBeNull()
    expect(dateWords(100, null)).toBeNull()
  })

  it('adds up in the math sheet: owed then, plus put on, less paid, is owed now', () => {
    const { math } = cardDirectionDrill(direction, 'en-US')
    expect(math?.terms).toEqual([
      { label: 'Owed on Oct 16', value: { cents: 350_000 } },
      { label: 'Put on cards', value: { cents: 180_000 }, op: 'plus' },
      { label: 'Paid', value: { cents: 130_000 }, op: 'minus' },
    ])
    expect(math?.result.value).toEqual({ cents: 350_000 + 180_000 - 130_000 })
  })
})
