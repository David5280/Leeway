// What a bill that moves with the season comes to over a year, worked out
// from its own payments (billYears.ts): City Water, dear in summer and cheap
// in winter. The test clock reads 2026-11-17.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { yearAverageCents } from '../src/domain/billYears.js'
import { getFinancialProfile } from '../src/domain/profile/profile.js'
import { getSettings } from '../src/domain/settings.js'
import { refreshInbox } from '../src/domain/notifications/notifier.js'
import { addDays, type IsoDate } from '../src/lib/dates.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

/** City Water from November 2025 to November 2026, oldest first: a year holds $1,200. */
const WATER = [
  ['2025-11-10', 5_500],
  ['2025-12-10', 5_000],
  ['2026-01-09', 4_800],
  ['2026-02-10', 5_400],
  ['2026-03-10', 5_000],
  ['2026-04-10', 6_000],
  ['2026-05-11', 8_000],
  ['2026-06-10', 14_000],
  ['2026-07-10', 19_000],
  ['2026-08-10', 20_000],
  ['2026-09-10', 16_000],
  ['2026-10-09', 10_800],
  ['2026-11-10', 6_000],
] as const

const newestFirst = (charges: readonly (readonly [IsoDate, number])[]) =>
  charges.map(([date, amountCents]) => ({ date, amountCents })).reverse()

/** Payments every `days` up to November 10th 2026, newest first. */
const every = (days: number, amounts: number[]) =>
  amounts.map((amountCents, i) => ({ date: addDays('2026-11-10', -days * i), amountCents }))

describe('yearAverageCents', () => {
  it('averages a year of payments, whatever the season it is now', () => {
    expect(yearAverageCents(newestFirst(WATER), 'month')).toBe(10_000)
    // A year up to August, its dearest month, starting from the August before.
    const summer = [
      ['2025-08-11', 21_000],
      ['2025-09-10', 16_000],
      ['2025-10-10', 10_800],
    ] as const
    const toAugust = [...summer, ...WATER.slice(0, 10)]
    const paid = toAugust.slice(1).reduce((sum, [, cents]) => sum + cents, 0)
    expect(yearAverageCents(newestFirst(toAugust), 'month')).toBeCloseTo(
      (paid * 365) / 364 / 12,
      -1,
    )
  })

  it('counts two payments in a cycle, as a sewer bill beside the water one', () => {
    const sewer = [...WATER, ['2026-11-04', 12_000] as const].sort(([a], [b]) => a.localeCompare(b))
    expect(yearAverageCents(newestFirst(sewer), 'month')).toBe(11_000)
  })

  it('averages by the cycle it falls due', () => {
    // $900 over four quarters of 91 days, a day short of a year.
    const quarterly = every(91, [30_000, 15_000, 30_000, 15_000, 28_000])
    expect(yearAverageCents(quarterly, 'quarter')).toBe(22_562)
  })

  it('says nothing with less than a year to go by', () => {
    expect(yearAverageCents(newestFirst(WATER.slice(1)), 'month')).toBeNull()
    expect(yearAverageCents([], 'month')).toBeNull()
  })

  it('says nothing for a steady bill, one price rise included', () => {
    const rent = every(30, [2_300, 2_300, 2_300, ...Array<number>(12).fill(1_550)])
    expect(yearAverageCents(rent, 'month')).toBeNull()
  })

  it('says nothing for a yearly bill, or shopping that shares its name', () => {
    const shopping = every(
      6,
      Array.from({ length: 70 }, (_, i) => 2_000 + (i % 7) * 1_500),
    )
    expect(yearAverageCents(shopping, 'month')).toBeNull()
    expect(yearAverageCents(every(100, [5_000, 9_000, 4_000, 8_000, 5_000]), 'year')).toBeNull()
  })
})

describe('a tracked bill', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(() => resetData(ctx.db))

  /** City Water, its year of payments synced and tracked at what November cost. */
  async function trackWater() {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'Everyday' })
    const utilities = await call('create_category', { name: 'Utilities', kind: 'expense' })
    for (const [date, amountCents] of WATER) {
      const id = await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'CITY WATER 0042',
        amountCents,
      })
      await call('update_transaction', { id, categoryId: utilities.id })
    }
    const bill = await call('create_bill', {
      name: 'City Water',
      amountCents: 6_000,
      cadence: 'month',
      anchorDate: '2026-12-10',
      matchPattern: 'city water',
      categoryId: utilities.id,
    })
    await refreshInbox(ctx)
    return bill.id as string
  }

  const water = async () => (await call('list_bills', {})).bills[0]!

  it('counts on its year in the months ahead, and on its amount for the next one', async () => {
    await trackWater()
    expect(await water()).toMatchObject({
      learnedAverageCents: 10_000,
      averageCents: null,
      monthlyCents: 10_000,
      amountCents: 6_000,
    })
  })

  it('leaves none of its payments in everyday spending, so each dollar counts once', async () => {
    await trackWater()
    const { monthly } = await getFinancialProfile(ctx.db, await getSettings(ctx.db), '2026-11-17')
    expect(monthly).toMatchObject({ everydaySpendingCents: 0, spendingCents: 10_000 })
  })

  it("goes by the owner's average first", async () => {
    const id = await trackWater()
    await call('update_bill', { id, averageCents: 9_000 })
    expect(await water()).toMatchObject({ monthlyCents: 9_000, learnedAverageCents: 10_000 })
  })

  it('forgets it once the bill reads other payments, and learns again', async () => {
    const id = await trackWater()
    await call('update_bill', { id, name: 'Water' })
    expect((await water()).learnedAverageCents).toBe(10_000)
    await call('update_bill', { id, matchPattern: 'somewhere else' })
    expect((await water()).learnedAverageCents).toBeNull()
    await refreshInbox(ctx)
    expect((await water()).learnedAverageCents).toBeNull()
  })
})
