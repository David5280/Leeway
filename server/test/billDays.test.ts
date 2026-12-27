// Bills usually paid on another day than they are due here (billDays.ts).
// The test clock reads 2026-11-17.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: Awaited<ReturnType<typeof createTestContext>>
const { call } = actionCaller(() => ctx)
let accountId: string
let bills: string

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(() => ctx.db.end())
beforeEach(async () => {
  await resetData(ctx.db)
  accountId = (await insertBankAccount(ctx.db, { name: 'Everyday' })).accountId
  bills = (await call('create_category', { name: 'Bills', kind: 'expense' })).id
})

/** A $300 bill tracked as due from `anchorDate`, with its payments. */
async function tracked(name: string, anchorDate: string, paidOn: string[]): Promise<string> {
  for (const date of paidOn) {
    const id = await insertBankTransaction(ctx.db, accountId, { date, name, amountCents: 30_000 })
    await call('update_transaction', { id, categoryId: bills })
  }
  const bill = await call('create_bill', {
    ...{ name, anchorDate, matchPattern: name, categoryId: bills },
    ...{ amountCents: 30_000, cadence: 'month' },
  })
  return bill.id
}

describe('get_bill_days', () => {
  it('lists the bills usually paid on another day than they are due', async () => {
    const early = await tracked('CAR LOAN', '2026-12-14', [
      ...['2026-07-09', '2026-08-10', '2026-09-09', '2026-10-09', '2026-11-14'],
    ])
    const late = await tracked('WATER', '2026-12-01', [
      ...['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05'],
    ])
    await tracked('RENT', '2026-12-01', ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-02'])
    const found = await call('get_bill_days', {})
    expect(found).toHaveLength(2)
    expect(found).toEqual(
      expect.arrayContaining([
        { billId: early, daysOff: -5 },
        { billId: late, daysOff: 4 },
      ]),
    )
  })

  it('has nothing to say before a bill is tracked', async () => {
    expect(await call('get_bill_days', {})).toEqual([])
  })
})
