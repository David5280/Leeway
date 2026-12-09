// A charge every few months sets money aside in its category's budget on its
// own: what the category leaves unspent since the charge last landed carries
// into the period it lands in again. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Category } from '../src/domain/categories.js'
import { cycleStarts, withCycleRollover } from '../src/domain/lumpyCharges.js'
import type { Found, PastTransaction, RecurringSeries } from '../src/domain/recurringSeries.js'
import type { PeriodConfig } from '../src/lib/periods.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const MONTHLY: PeriodConfig = { kind: 'monthly', startDay: 1 }

/** A series found: its cadence, category and the days it charged. */
function found(
  cadence: RecurringSeries['cadence'],
  categoryId: string | null,
  dates: string[],
  direction: RecurringSeries['direction'] = 'out',
): Found<PastTransaction> {
  const charges = dates.map((date) => ({ date }) as PastTransaction)
  const series = { cadence, categoryId, direction } as RecurringSeries
  return { series, charges, last: charges.at(-1)! }
}

describe('cycleStarts', () => {
  it('starts building the period after the charge last landed before this one', () => {
    const series = [found('quarter', 'health', ['2026-05-24', '2026-08-24', '2026-11-24'])]
    // In November's period the charge before it landed in August.
    expect(cycleStarts(series, '2026-11-01', MONTHLY)).toEqual(new Map([['health', '2026-09-01']]))
    // In December's, November's own charge just landed: nothing has built up yet.
    expect(cycleStarts(series, '2026-12-01', MONTHLY)).toEqual(new Map([['health', '2026-12-01']]))
  })

  it('reads only quarterly or yearly money out with a category and a charge before', () => {
    const series = [
      found('month', 'food', ['2026-09-03', '2026-10-03']),
      found('quarter', null, ['2026-08-24']),
      found('year', 'gifts', ['2025-12-02'], 'in'),
      found('year', 'insurance', ['2026-12-02']),
    ]
    expect(cycleStarts(series, '2026-11-01', MONTHLY)).toEqual(new Map())
  })

  it('keeps the latest start when a category holds two', () => {
    const series = [
      found('year', 'health', ['2026-02-10']),
      found('quarter', 'health', ['2026-08-24']),
      found('quarter', 'health', ['2026-07-02']),
    ]
    expect(cycleStarts(series, '2026-11-01', MONTHLY).get('health')).toBe('2026-09-01')
  })
})

describe('withCycleRollover', () => {
  const category = (id: string, fields: Partial<Category>) => ({ id, ...fields }) as Category
  it('carries a budgeted category from its cycle, and leaves the owner’s own rollover alone', () => {
    const categories = [
      category('health', { budgetCents: 20_000, rollover: false, rolloverSince: null }),
      category('gifts', { budgetCents: null, rollover: false, rolloverSince: null }),
      category('fun', { budgetCents: 5_000, rollover: true, rolloverSince: '2026-01-05' }),
      category('food', { budgetCents: 40_000, rollover: false, rolloverSince: null }),
    ]
    const starts = new Map([
      ['health', '2026-09-01'],
      ['gifts', '2026-09-01'],
      ['fun', '2026-09-01'],
    ])
    expect(
      withCycleRollover(categories, starts).map((c) => [c.id, c.rollover, c.rolloverSince]),
    ).toEqual([
      ['health', true, '2026-09-01'],
      ['gifts', false, null],
      ['fun', true, '2026-01-05'],
      ['food', false, null],
    ])
  })
})

// The test clock reads Nov 17, 2026, in a monthly budget.
describe('a quarterly charge in a budget', () => {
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
  })

  it('draws on what the months since the last one left, instead of reading far over', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' })
    const health = await call('create_category', {
      name: 'Health',
      kind: 'expense',
      budgetCents: 10_000,
    })
    for (const date of ['2026-02-14', '2026-05-14', '2026-08-14', '2026-11-14']) {
      await insertBankTransaction(ctx.db, accountId, {
        date,
        name: 'ACME CLINIC',
        amountCents: 26_400,
      })
    }
    await ctx.db.query('UPDATE transactions SET category_id = $1', [health.id])
    const row = (await call('get_budget', {})).categories.find((c) => c.categoryId === health.id)!
    // September and October left $100 each; August's own charge came before them.
    expect(row).toMatchObject({ carriedCents: 20_000, budgetCents: 30_000, spentCents: 26_400 })
    expect(row.status).not.toBe('over')
  })
})
