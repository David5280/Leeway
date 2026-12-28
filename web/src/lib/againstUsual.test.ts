import { describe, expect, it } from 'vitest'
import { CLOTHES, exampleLately } from '../test/spendingLately'
import { categoryRows, runningHigh, soFarBesideUsual, type CategoryRow } from './againstUsual'

const lately = exampleLately()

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

describe('soFarBesideUsual', () => {
  it('sets the days so far beside what as many usually cost, a category not spent in counted too', () => {
    const usual = lately.categories.reduce((sum, one) => sum + (one.usualCents ?? 0), 0)
    expect(soFarBesideUsual(lately)).toEqual({
      ...{ days: 5, spentCents: 22_500, usualCents: Math.round((usual * 5) / 14) },
      rows: categoryRows(lately, 3),
    })
  })

  it('says nothing in the first days, with nothing spent, or with nothing usual to go by', () => {
    const running = lately.stretches[3]!
    const withDays = (days: typeof running.days) => ({
      ...lately,
      stretches: [...lately.stretches.slice(0, 3), { ...running, days }],
    })
    expect(soFarBesideUsual(withDays(running.days.slice(0, 2)))).toBeNull()
    expect(
      soFarBesideUsual(withDays(running.days.map((day) => ({ ...day, spent: [] })))),
    ).toBeNull()
    const categories = lately.categories.map((one) => ({ ...one, usualCents: null }))
    expect(soFarBesideUsual({ ...lately, categories })).toBeNull()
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
