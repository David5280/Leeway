// Why spending changed (spendingDrivers.ts), alone and read from stored data
// through get_spending_drivers. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DRIVER_DAYS, driverOf, spendingDriversOf } from '../src/domain/spendingDrivers.js'
import { addDays } from '../src/lib/dates.js'
import { perMonth } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const FOOD = { id: 'food', name: 'Food', kind: 'expense' as const }
const NOW = [{ start: '2026-08-01', end: '2026-09-26' }]
const BEFORE = [{ start: '2026-06-06', end: '2026-08-01' }]

const bought = (amounts: number[], date = '2026-08-05', categoryId = 'food', primary = 'FOOD') =>
  amounts.map((amountCents) => ({
    ...{ date, amountCents, categoryId, providerCategoryPrimary: primary },
  }))
const month = (cents: number) => perMonth(cents, DRIVER_DAYS)

describe('driverOf', () => {
  it('puts a change down to buying more often when each costs the same', () => {
    const driver = driverOf(FOOD, bought([2_000, 2_000, 2_000]), bought([2_000]))
    expect(driver).toMatchObject({ changeCents: month(4_000), oftenCents: month(4_000) })
    expect(driver.priceCents).toBe(0)
  })

  it('puts it down to the price when the visits are the same', () => {
    const driver = driverOf(FOOD, bought([3_000, 3_000]), bought([2_000, 2_000]))
    expect(driver).toMatchObject({ oftenCents: 0, priceCents: month(2_000) })
    expect(driver).toMatchObject({
      now: { count: 2, eachCents: 3_000 },
      before: { count: 2, eachCents: 2_000 },
    })
  })

  it('splits a change of both so the parts add up, even when they pull apart', () => {
    const driver = driverOf(FOOD, bought([1_000, 1_000, 1_000, 1_000]), bought([3_000, 3_000]))
    expect(driver.oftenCents).toBeGreaterThan(0)
    expect(driver.priceCents).toBeLessThan(0)
    expect(driver.oftenCents + driver.priceCents).toBe(month(4_000 - 6_000))
  })

  it('calls something new, or given up, all how often', () => {
    expect(driverOf(FOOD, bought([5_000]), [])).toMatchObject({
      ...{ oftenCents: month(5_000), priceCents: 0 },
      before: { count: 0, eachCents: 5_000 },
    })
    expect(driverOf(FOOD, [], bought([5_000]))).toMatchObject({
      ...{ oftenCents: month(-5_000), priceCents: 0 },
    })
    expect(driverOf(FOOD, [], [])).toMatchObject({
      changeCents: 0,
      now: { count: 0, eachCents: 0 },
    })
  })

  it('takes money given back off what was paid', () => {
    const driver = driverOf(FOOD, bought([4_000, 4_000, -2_000]), bought([4_000, 4_000]))
    expect(driver).toMatchObject({ oftenCents: 0, now: { count: 2, eachCents: 3_000 } })
  })
})

describe('spendingDriversOf', () => {
  const FUN = { id: 'fun', name: 'Fun', kind: 'expense' as const }
  const PAY = { id: 'pay', name: 'Pay', kind: 'income' as const }

  it('lists the biggest changes up or down, and counts the small ones only in the whole', () => {
    const purchases = [
      ...bought([10_000]),
      ...bought([30_000], '2026-07-01', 'fun'),
      ...bought([1_000], '2026-08-05', 'pets'),
      ...bought([90_000], '2026-08-05', 'pay'),
      ...bought([90_000], '2026-08-05', 'food', 'BANK_FEES'),
      // Outside both stretches.
      ...bought([90_000], '2026-09-26'),
    ]
    const pets = { id: 'pets', name: 'Pets', kind: 'expense' as const }
    const all = spendingDriversOf(purchases, [FOOD, FUN, pets, PAY], NOW, BEFORE)
    expect(all.drivers.map((one) => [one.name, one.changeCents])).toEqual([
      ['Fun', month(-30_000)],
      ['Food', month(10_000)],
    ])
    expect(all.changeCents).toBe(month(-30_000) + month(10_000) + month(1_000))
    expect(all.since).toEqual({ now: '2026-08-01', before: '2026-06-06' })
  })
})

describe('get_spending_drivers', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(async () => {
    await ctx.db.end()
  })
  beforeEach(async () => {
    await resetData(ctx.db)
    ctx.setNow(new Date('2026-11-17T18:00:00Z'))
  })

  it('compares the last eight weeks with the eight before, a bill aside', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const food = await call('create_category', { name: 'Food' })
    const spend = async (date: string, name: string, amountCents: number) => {
      const id = await insertBankTransaction(ctx.db, accountId, { date, name, amountCents })
      await ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, food.id])
    }
    const starts = addDays('2026-11-17', -DRIVER_DAYS)
    await spend(addDays(starts, -1), 'Noodle Bar', 4_000)
    // A day short of both stretches, there is nothing to compare yet.
    expect(await call('get_spending_drivers')).toEqual({ change: null })
    await spend(addDays(starts, -DRIVER_DAYS), 'Taco Stand', 4_000)
    for (const [i, name] of ['Corner Cafe', 'Pie Shop', 'Soup House'].entries()) {
      await spend(addDays(starts, 3 * i * i), name, 4_000)
    }
    for (const date of ['2026-07-20', '2026-08-20', '2026-09-20', '2026-10-20']) {
      await spend(date, 'STREAMBOX', 9_000)
    }
    const { change } = await call('get_spending_drivers')
    expect(change!.drivers).toEqual([
      expect.objectContaining({
        ...{ name: 'Food', changeCents: month(4_000), oftenCents: month(4_000), priceCents: 0 },
        ...{ now: { count: 3, eachCents: 4_000 }, before: { count: 2, eachCents: 4_000 } },
      }),
    ])
  })
})
