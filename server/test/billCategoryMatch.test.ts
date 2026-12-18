// A bill with no match text but a category, like a loan paid back to a person
// over a payment app: a payment filed under that category for exactly the
// bill's amount pays it, so the owner's rule that files the payment is the
// only setup. The same test decides the bill's status and what it takes out
// of everyday spending (PAYS_BILL in billPayments.ts).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { billPaymentsByRange } from '../src/domain/paidToBills.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads 2026-11-17, in UTC.
let ctx: AppContext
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

const LOAN_CENTS = 77753

/** A $777.53 loan due the 5th, filed under Debt payments, tracked on Nov 1. */
async function loan(matchPattern: string | null = null) {
  const category = await call('create_category', { name: 'Debt payments' })
  const bill = await call('create_bill', {
    name: 'Loan',
    amountCents: LOAN_CENTS,
    cadence: 'month',
    anchorDate: '2026-11-05',
    matchPattern,
    categoryId: category.id,
  })
  // Tracked before its first due date, so Leeway has to see that one paid.
  await ctx.db.query(`UPDATE bills SET created_at = '2026-11-01T12:00:00Z' WHERE id = $1`, [
    bill.id,
  ])
  return { billId: bill.id, categoryId: category.id }
}

/** A Venmo payment on Nov 6, filed under the category given, as a rule would file it. */
async function venmo(categoryId: string | null, amountCents = LOAN_CENTS) {
  const { accountId } = await insertBankAccount(ctx.db)
  const id = await insertBankTransaction(ctx.db, accountId, {
    date: '2026-11-06',
    name: 'VENMO PAYMENT 1029384756',
    merchantName: 'Venmo',
    amountCents,
  })
  await ctx.db.query('UPDATE transactions SET category_id = $2 WHERE id = $1', [id, categoryId])
  return accountId
}

const loanBill = async () => (await call('list_bills', {})).bills[0]

describe('a bill with no match text but a category', () => {
  it('counts a payment in its category at its exact amount, and follows its account', async () => {
    const { categoryId } = await loan()
    const accountId = await venmo(categoryId)
    expect(await loanBill()).toMatchObject({
      status: 'paid',
      nextDueDate: '2026-12-05',
      lastPaidDate: '2026-11-06',
      lastPaidCents: LOAN_CENTS,
      accountId,
    })
  })

  it('stays overdue for a payment in its category at another amount', async () => {
    const { categoryId } = await loan()
    await venmo(categoryId, LOAN_CENTS - 1)
    expect(await loanBill()).toMatchObject({ status: 'overdue', lastPaidDate: null })
  })

  it('stays overdue for its amount filed under another category, or none', async () => {
    await loan()
    const other = await call('create_category', { name: 'Sent to people' })
    await venmo(other.id)
    await venmo(null)
    expect(await loanBill()).toMatchObject({ status: 'overdue', lastPaidDate: null })
  })

  it('goes by its match text alone when it has one', async () => {
    const { categoryId } = await loan('lender')
    await venmo(categoryId)
    expect(await loanBill()).toMatchObject({ status: 'overdue', lastPaidDate: null })
  })

  it('takes the payment out of everyday spending, once', async () => {
    const { categoryId } = await loan()
    await venmo(categoryId)
    const ranges = [
      { start: '2026-11-01', end: '2026-12-01' },
      { start: '2026-10-01', end: '2026-11-01' },
    ]
    expect(await billPaymentsByRange(ctx.db, ranges, false)).toEqual([LOAN_CENTS, 0])
  })
})
