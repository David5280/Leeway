// What big purchases come to in a usual month (bigPace.ts): the rate
// of the past year, not of the few usual weeks everyday spending is read from.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { bigPace, readBigPace } from '../src/domain/bigPace.js'
import { historyBetween, type StoredTransaction } from '../src/domain/recurring.js'
import { getSettings } from '../src/domain/settings.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const TODAY = '2026-12-27'
const LONG_AGO = '2025-01-01'
/** The usual days: the eight weeks before the holidays. */
const USUAL = [{ start: '2026-09-25', end: '2026-11-20' }]
const bought = (date: string, amountCents: number, fun = true) => ({ date, amountCents, fun })

describe('bigPace', () => {
  it('spreads a year of them over its months, and says what the usual days held', () => {
    const things = [
      bought('2026-02-10', 60_000),
      bought('2026-06-26', 90_000, false),
      bought('2026-10-11', 30_000),
    ]
    expect(bigPace(things, USUAL, LONG_AGO, TODAY)).toEqual({
      monthlyCents: 15_000,
      funMonthlyCents: 7_500,
      landedCents: 30_000,
    })
  })

  it('leaves out what the holidays brought, and what is over a year old', () => {
    const things = [
      bought('2025-12-26', 500_000),
      bought('2025-12-27', 12_000),
      bought('2026-12-10', 108_000),
      bought('2026-12-26', 24_000),
    ]
    expect(bigPace(things, USUAL, LONG_AGO, TODAY)).toMatchObject({
      monthlyCents: 3_000,
      landedCents: 0,
    })
  })

  it('scales a shorter history up to a year, holidays aside', () => {
    // From May 24th there are 181 ordinary days, of the 329 in the year.
    const things = [bought('2026-06-26', 181_000)]
    expect(bigPace(things, USUAL, '2026-05-24', TODAY)?.monthlyCents).toBe(Math.round(329_000 / 12))
  })

  it('says nothing with less than about half a year to go by', () => {
    expect(bigPace([bought('2026-10-11', 30_000)], USUAL, '2026-08-01', TODAY)).toBeNull()
  })
})

describe('readBigPace', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  const { call } = actionCaller(() => ctx)
  const readPace = async (yearly: StoredTransaction[] = []) =>
    readBigPace(ctx.db, await getSettings(ctx.db), USUAL, yearly, TODAY)
  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(() => resetData(ctx.db))

  it('counts no yearly charge, and nothing under the size that makes one big', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const buy = (date: string, name: string, amountCents: number, detailed?: string) =>
      insertBankTransaction(ctx.db, accountId, { date, name, amountCents, detailed })
    await buy('2025-11-01', 'CORNER SHOP', 2_000)
    const sofa = await buy('2026-03-03', 'SOFA HOUSE', 120_000)
    // With no category that is plainly essential, none is plainly fun.
    await call('create_category', { name: 'Groceries', kind: 'expense' })
    const fun = await call('create_category', { name: 'Shopping', kind: 'expense' })
    await call('update_transaction', { id: sofa, categoryId: fun.id })
    const fee = await buy('2026-04-01', 'ANNUAL MEMBERSHIP FEE', 60_000)
    const vet = await buy('2026-05-05', 'PET CLINIC', 60_000, 'MEDICAL_VETERINARY_SERVICES')
    await call('update_transaction', { id: vet, categoryId: fun.id })
    await buy('2026-10-11', 'WAREHOUSE CLUB', 36_000)
    await buy('2026-10-12', 'WAREHOUSE CLUB', 19_900)
    const history = await historyBetween(ctx.db, LONG_AGO, TODAY)
    const yearly = history.filter((charge) => charge.id === fee)
    expect(await readPace(yearly)).toEqual({
      monthlyCents: 18_000,
      // Nobody chooses a vet bill, whatever it is filed under, and what is not
      // sorted yet may be no choice either, so only the sofa is for fun.
      funMonthlyCents: 10_000,
      landedCents: 36_000,
    })
  })

  it('leaves a charge that comes every month to everyday spending, so a new one counts in full', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    await insertBankTransaction(ctx.db, accountId, {
      ...{ date: '2025-11-01', name: 'CORNER SHOP', amountCents: 2_000 },
    })
    // Rent that began three months ago, with no bill to track it.
    for (const date of ['2026-10-01', '2026-11-01', '2026-12-01'])
      await insertBankTransaction(ctx.db, accountId, {
        ...{ date, name: 'ELM STREET RENT', amountCents: 150_000 },
      })
    expect(await readPace()).toMatchObject({
      monthlyCents: 0,
      landedCents: 0,
    })
  })

  it('says nothing before the first transaction', async () => {
    expect(await readPace()).toBeNull()
  })
})
