// The next year of paychecks (horizon/paycheckYear.ts), alone and read from
// stored data through get_paycheck_year. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { extraMonths, yearOf } from '../src/domain/horizon/paycheckYear.js'
import type { DueItem, Stretch } from '../src/domain/horizon/stretches.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, everyDays, insertPaychecks } from './fixtures/pay.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

const due = (name: string, amountCents: number, accountId: string | null = null): DueItem => ({
  ...{ name, date: '2026-12-01', amountCents, accountId, billId: null, estimated: false },
})
const stretch = (from: string, items: DueItem[] = [], paid = true): Stretch => ({
  ...{ from, to: from, paid, startCents: 200_000, due: items, everydayCents: 120_000 },
})

describe('yearOf', () => {
  it('says what each paycheck’s bills leave free, card payments aside, and who helps whom', () => {
    const year = yearOf(
      [
        stretch('2026-11-17', [due('Water', 9_000)], false),
        stretch('2026-11-27', [due('Phone', 5_000), due('Card', 40_000, 'card')]),
        stretch('2026-12-11', [due('Rent', 110_000)]),
      ],
      'biweek',
    )
    expect(year).toMatchObject({ paycheckCents: 200_000, everydayCents: 120_000 })
    expect(year.paychecks.map((one) => [one.payday, one.billsCents, one.freeCents])).toEqual([
      ['2026-11-27', 5_000, 75_000],
      ['2026-12-11', 110_000, -30_000],
    ])
    expect(year.freeCents).toBe(45_000)
    expect(year.kept).toEqual([{ from: '2026-11-27', payday: '2026-12-11', cents: 30_000 }])
  })
})

describe('extraMonths', () => {
  it('finds the whole months with a third paycheck every two weeks, or a fifth every week', () => {
    expect(extraMonths(everyDays('2026-11-27', 14, 26), 'biweek')).toEqual(['2027-04', '2027-10'])
    // November and February are only partly here, so neither is counted.
    expect(extraMonths(everyDays('2026-11-06', 7, 14), 'week')).toEqual(['2027-01'])
  })

  it('finds none for pay that comes by the month', () => {
    expect(extraMonths(['2026-12-01', '2026-12-31', '2027-01-15'], 'semimonth')).toEqual([])
  })
})

describe('get_paycheck_year', () => {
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

  it('is null before a paycheck can be planned', async () => {
    expect(await call('get_paycheck_year')).toEqual({ year: null })
  })

  it('reaches a year ahead, with every date a bill is due on', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    const bill = { name: 'Rent', amountCents: 90_000, cadence: 'month' }
    await call('create_bill', { ...bill, anchorDate: '2026-12-01' })
    await call('create_bill', {
      ...{ name: 'Insurance', amountCents: 60_000, cadence: 'year', anchorDate: '2027-06-20' },
    })
    await call('create_category', { name: 'Groceries', budgetCents: 40_000 })
    const { year } = await call('get_paycheck_year')
    const bills = year!.paychecks.flatMap((one) => one.bills)
    expect(year!.paychecks.length).toBeGreaterThanOrEqual(26)
    expect(bills.filter((one) => one.name === 'Rent')).toHaveLength(12)
    expect(bills.filter((one) => one.name === 'Insurance')).toHaveLength(1)
    // The weeks on Home come from the same read, so the two agree.
    const { stretches } = (await call('get_horizon')).paychecks!
    expect(year!.paychecks[0]).toMatchObject({ payday: stretches[1]!.from, to: stretches[1]!.to })
    expect(year!.everydayCents).toBe(stretches[1]!.everydayCents)
  })
})
