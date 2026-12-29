// The next year of paychecks (horizon/paycheckYear.ts), alone and read from
// stored data through get_paycheck_year. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { yearOf } from '../src/domain/horizon/paycheckYear.js'
import type { DueItem, Stretch } from '../src/domain/horizon/stretches.js'
import { actionCaller } from './actionCaller.js'
import { addDays } from '../src/lib/dates.js'
import { BIWEEKLY, everyDays, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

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
      ['2027-04-01'],
    )
    expect(year).toMatchObject({ paycheckCents: 200_000, everydayCents: 120_000 })
    expect(year.paychecks.map((one) => [one.payday, one.billsCents, one.freeCents])).toEqual([
      ['2026-11-27', 5_000, 75_000],
      ['2026-12-11', 110_000, -30_000],
    ])
    expect(year.freeCents).toBe(45_000)
    expect(year.extraMonths).toEqual(['2027-04-01'])
    expect(year.kept).toEqual([{ from: '2026-11-27', payday: '2026-12-11', cents: 30_000 }])
  })

  it('puts a cost expected once a year on the paycheck it falls to', () => {
    const club = { name: 'Club', date: '2026-12-11', amountCents: 60_000, expected: true as const }
    const stretches = [stretch('2026-11-27'), stretch('2026-12-11', [due('Rent', 50_000)])]
    const { paychecks } = yearOf(stretches, [], [club, { ...club, date: '2028-01-01' }])
    expect(paychecks.map((one) => one.freeCents)).toEqual([80_000, -30_000])
    expect(paychecks[1]!.bills.map((one) => one.name)).toEqual(['Rent', 'Club'])
  })

  it('shares a cost spent over weeks between the paychecks of those days, to the cent', () => {
    const fortnight = (from: string) => ({ ...stretch(from), to: addDays(from, 13) })
    const days = ['2026-11-06', '2026-11-20', '2026-12-04', '2026-12-18', '2027-01-01']
    const gifts = {
      ...{ name: 'Holidays', date: '2026-11-25', through: '2026-12-25', amountCents: 100_001 },
      expected: true as const,
    }
    const { paychecks } = yearOf(days.map(fortnight), [], [gifts])
    // 9, 14 and 8 of its 31 days.
    expect(paychecks.map((one) => one.billsCents)).toEqual([0, 29_033, 45_161, 25_807, 0])
    expect(paychecks.flatMap((one) => one.bills).map((one) => one.date)).toEqual([
      ...['2026-11-25', '2026-12-04', '2026-12-18'],
    ])
    expect(paychecks[1]!.bills[0]).not.toHaveProperty('through')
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

  it('expects a yearly renewal no bill tracks, until it is saved for', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    await call('create_category', { name: 'Groceries', budgetCents: 40_000 })
    const renewed = { name: 'Acme Annual Membership', amountCents: 48_000, date: '2026-01-10' }
    await insertBankTransaction(ctx.db, accountId, renewed)
    const expected = async () => {
      const { year } = await call('get_paycheck_year')
      return year!.paychecks.flatMap((one) => one.bills)
    }
    const [club, ...others] = await expected()
    expect(others).toEqual([])
    expect(club).toMatchObject({ amountCents: 48_000, date: '2027-01-10', expected: true })
    const { suggestions } = await call('list_sinking_funds')
    const { key, name, amountCents, cadence, dueDate } = suggestions[0]!
    await call('add_sinking_fund', { sourceKey: key, name, amountCents, cadence, dueDate })
    expect(await expected()).toEqual([])
  })

  it('spreads the holidays over the paychecks of their season', async () => {
    ctx.setNow(new Date('2026-12-27T18:00:00Z'))
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const paydays = [...BIWEEKLY, ...everyDays(addDays(BIWEEKLY.at(-1)!, 14), 14, 3)]
    await insertPaychecks(ctx.db, accountId, paydays, 210_000)
    const fun = await call('create_category', { name: 'Fun', budgetCents: 40_000 })
    const gift = { name: 'Toy Shop', amountCents: 90_000, date: '2026-12-10' }
    const id = await insertBankTransaction(ctx.db, accountId, gift)
    await call('update_transaction', { id, categoryId: fun.id })
    const { year } = await call('get_paycheck_year')
    const parts = year!.paychecks
      .flatMap((one) => one.bills)
      .filter((one) => one.name === 'Holidays')
    expect(parts.length).toBeGreaterThanOrEqual(3)
    expect(parts[0]!.date).toBe('2027-11-20')
    expect(parts.reduce((sum, one) => sum + one.amountCents, 0)).toBe(90_000)
  })

  it('charges a heating bill its winter amount for a season, not all year', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    await call('create_category', { name: 'Groceries', budgetCents: 40_000 })
    await call('create_bill', {
      ...{ name: 'Heating', matchPattern: 'heating', amountCents: 30_000, averageCents: 18_000 },
      ...{ cadence: 'month', anchorDate: '2026-12-01' },
    })
    const { year } = await call('get_paycheck_year')
    const amounts = year!.paychecks.flatMap((one) => one.bills).map((one) => one.amountCents)
    expect(amounts.slice(0, 3)).toEqual([30_000, 30_000, 30_000])
    expect(new Set(amounts.slice(3))).toEqual(new Set([18_000]))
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
    // The months get_pay finds with a third paycheck.
    expect(year!.extraMonths).toEqual(['2027-04-01', '2027-10-01'])
    // The weeks on Home come from the same read, so the two agree.
    const { stretches } = (await call('get_horizon')).paychecks!
    expect(year!.paychecks[0]).toMatchObject({ payday: stretches[1]!.from, to: stretches[1]!.to })
    expect(year!.everydayCents).toBe(stretches[1]!.everydayCents)
  })
})
