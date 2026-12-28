import { describe, expect, it } from 'vitest'
import { CLOTHES, EATING_OUT, exampleLately, FOOD, paycheck } from '../../test/spendingLately'
import {
  categoryRows,
  climbOf,
  easing,
  isToday,
  moneyBack,
  latestStretches,
  spotAt,
  offsetOf,
  planRecord,
  runningHigh,
  standingOn,
  todayIn,
  type CategoryRow,
} from './view'

const lately = exampleLately()

describe('the day looked at', () => {
  it('starts on today, in the paycheck that is running', () => {
    expect(todayIn(lately)).toEqual({ stretch: 3, day: 4 })
    expect(isToday(lately, { stretch: 3, day: 4 })).toBe(true)
    expect(isToday(lately, { stretch: 3, day: 3 })).toBe(false)
    expect(isToday(lately, { stretch: 2, day: 4 })).toBe(false)
  })

  it.each([
    [-3, { stretch: 0, day: 0 }],
    [13.9, { stretch: 0, day: 13 }],
    [14, { stretch: 1, day: 0 }],
    // Days still to come read as today.
    [55, { stretch: 3, day: 4 }],
  ])('is found %s days along', (offset, spot) => {
    expect(spotAt(lately, offset)).toEqual(spot)
  })

  it('knows how far along it is', () => {
    expect(offsetOf(lately, { stretch: 1, day: 3 })).toBe(17)
  })

  it('counts from the first paycheck there is room for', () => {
    const shown = latestStretches(lately, 2)
    expect(shown.stretches.map((one) => one.start)).toEqual(['2026-08-07', '2026-08-21'])
    expect(offsetOf(shown, todayIn(shown))).toBe(18)
  })
})

describe('climbOf', () => {
  it('adds each day up by what it was for', () => {
    const climb = climbOf(lately.stretches[3]!, lately.categories)
    expect(climb.map((day) => day.totalCents)).toEqual([6_000, 6_000, 21_000, 22_500, 22_500])
    expect(climb[3]).toMatchObject({ everyday: 12_000, fun: 9_000, unsorted: 1_500 })
  })

  it('never falls below nothing, and counts a category it does not know as unsorted', () => {
    const refunded = paycheck('2026-08-21', [
      [0, 'gone', 500],
      [1, FOOD, -2_000],
    ])
    const climb = climbOf(refunded, lately.categories)
    expect(climb[0]).toMatchObject({ unsorted: 500, totalCents: 500 })
    expect(climb[1]!.totalCents).toBe(0)
  })
})

describe('standingOn', () => {
  it('gives the day, the paycheck by then, and what was left of its plan', () => {
    expect(standingOn(lately, { stretch: 3, day: 2 })).toEqual({
      date: '2026-08-23',
      dayCents: 15_000,
      soFarCents: 21_000,
      leftCents: 39_000,
      most: { name: 'Eating out', cents: 9_000 },
    })
  })

  it('goes below zero past the plan, and says nothing of a plan there was not', () => {
    expect(standingOn(lately, { stretch: 1, day: 13 }).leftCents).toBe(-8_000)
    expect(standingOn(lately, { stretch: 2, day: 13 }).leftCents).toBeNull()
  })

  it('names nothing on a day with no spending', () => {
    expect(standingOn(lately, { stretch: 3, day: 4 })).toMatchObject({ dayCents: 0, most: null })
  })
})

describe('categoryRows', () => {
  it('sets each category beside what as many days usually cost, the most first', () => {
    const rows = categoryRows(lately, 3)
    expect(rows.map((row) => [row.name, row.cents, row.usualCents])).toEqual([
      // Usual for five of fourteen days: $420 of food, $80 out.
      ['Groceries', 12_000, 15_000],
      ['Eating out', 9_000, 2_857],
      ['Not sorted yet', 1_500, 0],
    ])
    expect(rows.map((row) => row.extraCents)).toEqual([0, 6_143, 1_500])
  })

  it('takes a whole paycheck’s usual for a finished one', () => {
    const clothes = categoryRows(lately, 1).find((row) => row.categoryId === CLOTHES)!
    expect(clothes).toMatchObject({ cents: 18_000, usualCents: 6_000, extraCents: 12_000 })
  })

  it('has nothing above usual while usual is not known', () => {
    const categories = lately.categories.map((one) => ({ ...one, usualCents: null }))
    const rows = categoryRows({ ...lately, categories }, 3)
    expect(rows.map((row) => [row.usualCents, row.extraCents])).toEqual(
      Array.from({ length: 3 }, () => [null, 0]),
    )
  })
})

describe('moneyBack', () => {
  it('is what the rows add up past the total by', () => {
    const refunded = paycheck('2026-08-21', [
      [0, FOOD, 6_000],
      [1, CLOTHES, -2_500],
    ])
    const returned = { ...lately, stretches: [refunded] }
    expect(moneyBack(returned, 0)).toBe(2_500)
    const listed = categoryRows(returned, 0).reduce((sum, row) => sum + row.cents, 0)
    expect(listed - moneyBack(returned, 0)).toBe(refunded.spentCents)
  })

  it('is nothing for a refund the same category made up for', () => {
    expect(moneyBack(lately, 1)).toBe(0)
  })
})

describe('runningHigh', () => {
  const row = (name: string, usualCents: number, cents: number): CategoryRow => ({
    categoryId: name,
    name,
    job: 'fun',
    cents,
    usualCents,
    usualSmallCents: usualCents,
    extraCents: Math.max(0, cents - usualCents),
  })

  it('names the one furthest above its usual', () => {
    const rows = [
      row('Rent', 100_000, 110_000),
      row('Games', 2_000, 5_000),
      row('Out', 5_000, 9_000),
    ]
    expect(runningHigh(rows)?.name).toBe('Out')
  })

  it('leaves small change and small shares alone', () => {
    expect(runningHigh([row('Gum', 100, 2_000), row('Rent', 100_000, 119_000)])).toBeNull()
    expect(runningHigh([])).toBeNull()
  })
})

describe('planRecord', () => {
  it('counts the finished paychecks that had a plan, and how far past they usually went', () => {
    expect(planRecord(lately)).toEqual({ held: 2, past: 1, pastByCents: 8_000 })
  })

  it('leaves the holidays out', () => {
    const over = (start: string) => paycheck(start, [[0, EATING_OUT, 90_000]])
    const stretches = ['2026-11-06', '2026-11-20', '2026-12-18', '2027-01-01'].map(over)
    expect(planRecord({ ...lately, stretches: [...stretches, over('2027-01-15')] })).toEqual({
      held: 2,
      past: 2,
      pastByCents: 30_000,
    })
  })

  it('has nothing to say of none', () => {
    expect(planRecord(latestStretches(lately, 1))).toEqual({ held: 0, past: 0, pastByCents: 0 })
  })
})

describe('easing', () => {
  const running = (changes: Partial<typeof lately>, projectedCents: number | null = 65_000) => ({
    ...lately,
    stretches: [...lately.stretches.slice(0, -1), { ...lately.stretches[3]!, projectedCents }],
    ...changes,
  })

  it('asks for no more than the pace ends past, from the biggest thing for fun', () => {
    expect(easing(lately)).toEqual({
      name: 'Eating out',
      usualCents: 5_143,
      days: 9,
      lessCents: 5_000,
      stillPastCents: 0,
    })
  })

  it('says how far past going without it would still leave things', () => {
    expect(easing(running({}, 70_000))).toMatchObject({ lessCents: 5_143, stillPastCents: 4_857 })
  })

  it('asks for nothing when the pace ends inside, or there is no telling', () => {
    expect(easing(running({}, 60_000))).toBeNull()
    expect(easing(running({}, null))).toBeNull()
    const unheld = { ...lately.stretches[3]!, limitCents: null }
    expect(easing({ ...lately, stretches: [unheld] })).toBeNull()
  })

  it('never asks for less food, nor names something too small to help', () => {
    const everyday = lately.categories.filter((one) => one.job !== 'fun')
    expect(easing(running({ categories: everyday }))).toBeNull()
    const small = lately.categories.map((one) => ({ ...one, usualCents: 3_000 }))
    expect(easing(running({ categories: small }))).toBeNull()
    const unknown = lately.categories.map((one) => ({ ...one, usualCents: null }))
    expect(easing(running({ categories: unknown }))).toBeNull()
  })
})
