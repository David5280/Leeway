// What the holidays cost over a usual stretch as long, and that the rest of
// the year counts on that very figure. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { compareHolidays, lastHolidays } from '../src/domain/holidays.js'
import { HOLIDAYS_KEY } from '../src/domain/sinkingFunds/detect.js'
import { holidaysOf } from '../src/domain/usualSpending.js'
import { addDays } from '../src/lib/dates.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('lastHolidays', () => {
  it.each([
    ['2026-11-19', '2025-11-20'],
    ['2026-12-25', '2025-11-20'],
    ['2026-12-26', '2026-11-20'],
  ])('on %s are those that started %s', (today, start) => {
    expect(lastHolidays(today).start).toBe(start)
  })
})

describe('compareHolidays', () => {
  const categories = [
    { id: 'gifts', name: 'Gifts', kind: 'expense' as const },
    { id: 'food', name: 'Food', kind: 'expense' as const },
    { id: 'gas', name: 'Gas', kind: 'expense' as const },
    { id: 'pay', name: 'Pay', kind: 'income' as const },
  ]
  const total = (categoryId: string, amountCents: number) => ({ categoryId, amountCents, count: 1 })
  /** 36 days of holidays against 28 usual days of $280 on food and $56 on gas. */
  const compare = (today: string, spent: ReturnType<typeof total>[]) =>
    compareHolidays({
      season: holidaysOf(2026),
      today,
      categories,
      spent,
      usual: { days: 28, totals: [total('food', 28_000), total('gas', 5_600)] },
    })

  it('sets each category beside as many usual days, most extra first', () => {
    const spent = [
      total('gifts', 80_000),
      total('food', 56_000),
      total('gas', 3_600),
      total('pay', -200_000),
    ]
    expect(compare('2026-12-26', spent)).toEqual({
      start: '2026-11-20',
      through: '2026-12-25',
      over: true,
      spentCents: 139_600,
      usualCents: 43_200,
      extraCents: 96_400,
      categories: [
        {
          categoryId: 'gifts',
          name: 'Gifts',
          spentCents: 80_000,
          usualCents: 0,
          extraCents: 80_000,
        },
        {
          categoryId: 'food',
          name: 'Food',
          spentCents: 56_000,
          usualCents: 36_000,
          extraCents: 20_000,
        },
      ],
    })
  })

  it('counts only the days so far while they are on', () => {
    // Ten days in, ten usual days of food are $100.
    expect(compare('2026-11-29', [total('food', 50_000)])).toMatchObject({
      through: '2026-11-29',
      over: false,
      usualCents: 12_000,
    })
  })

  it('says nothing when they cost little more than usual', () => {
    expect(compare('2026-12-26', [total('food', 60_000)])).toBeNull()
  })
})

describe('the holidays, planned for once they are over', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  let accountId: string
  let shopping: string

  /** One charge in every four days, from `start` until `end`. */
  async function shops(start: string, end: string, cents: number) {
    for (let date = start; date < end; date = addDays(date, 4)) {
      // No two alike, so they read as shopping and never as a repeating charge.
      const amountCents = cents + ((Number(date.slice(-2)) * 700) % 1_900)
      const id = await insertBankTransaction(ctx.db, accountId, {
        ...{ date, name: 'ACME STORE', amountCents },
      })
      await ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, shopping])
    }
  }

  /** The holidays among the suggested savings on a day. */
  async function plannedOn(day: string) {
    ctx.setNow(new Date(`${day}T18:00:00Z`))
    const { suggestions } = await call('list_sinking_funds')
    return suggestions.find((one) => one.key === HOLIDAYS_KEY)
  }

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    accountId = (await insertBankAccount(ctx.db, { subtype: 'checking' })).accountId
    shopping = (await call('create_category', { name: 'Shopping' })).id
    await shops('2026-08-01', '2026-11-20', 3_000)
    await shops('2026-11-20', '2026-12-26', 12_000)
  })

  it('are the same figure the holidays card shows, due when the next ones start', async () => {
    const planned = await plannedOn('2026-12-27')
    const { holidays } = await call('get_unusual_spending')
    expect(planned).toMatchObject({
      amountCents: holidays!.extraCents,
      cadence: 'year',
      dueDate: '2027-11-20',
      basis: 'holidays',
    })
  })

  it('wait until the season is over', async () => {
    expect(await plannedOn('2026-12-20')).toBeUndefined()
  })

  it('hold still all year, through the next season, whatever is spent since', async () => {
    const first = await plannedOn('2026-12-27')
    await shops('2026-12-28', '2027-12-20', 9_000)
    expect(await plannedOn('2027-11-10')).toEqual(first)
    // Once the next ones have begun, what is saved from then on is for the year after.
    expect(await plannedOn('2027-12-20')).toEqual({ ...first, dueDate: '2028-11-20' })
  })
})
