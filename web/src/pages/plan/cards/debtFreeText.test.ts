// The debt free date's words: the months offered and how the plan stands.

import { describe, expect, it } from 'vitest'
import { goalWords, monthChoices, MONTHS_AHEAD } from './debtFreeText'

const money = (cents: number) => `$${cents / 100}`

describe('monthChoices', () => {
  it('offers each month from next month, five years ahead, as its first day', () => {
    const months = monthChoices('2026-12-31', 'en-US')
    expect(months).toHaveLength(MONTHS_AHEAD)
    expect(months[0]).toEqual({ value: '2027-01-01', label: 'Jan 2027' })
    expect(months[1]).toEqual({ value: '2027-02-01', label: 'Feb 2027' })
    expect(months.at(-1)!.value).toBe('2031-12-01')
  })
})

describe('goalWords', () => {
  it('says the plan is on track, and what it takes from fun money when it takes any', () => {
    const goal = { by: '2027-06-01', onTrack: true, fromFunCents: 38_000 }
    expect(goalWords(goal, 'en-US', money)).toBe(
      'On track for Jun 2027, with $380 a paycheck less fun money.',
    )
    expect(goalWords({ ...goal, fromFunCents: 0 }, 'en-US', money)).toBe('On track for Jun 2027.')
  })

  it('says when pay as it is does not get there', () => {
    const goal = { by: '2027-01-01', onTrack: false, fromFunCents: 112_700 }
    expect(goalWords(goal, 'en-US', money)).toBe(
      'Not on track for Jan 2027 with your pay as it is, with $1127 a paycheck less fun money.',
    )
  })
})
