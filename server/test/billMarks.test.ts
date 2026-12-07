import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { withMarkedPayment } from '../src/domain/billMarks.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

// The test clock reads 2026-11-17, in UTC.
let ctx: AppContext
const { call, callError } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
})

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

/** A $777.53 loan due the 5th with no match text, tracked on Nov 1. */
async function loan(matchPattern: string | null = null) {
  const bill = await call('create_bill', {
    name: 'Loan',
    amountCents: 77753,
    cadence: 'month',
    anchorDate: '2026-11-05',
    matchPattern,
  })
  // Tracked before its first due date, so Leeway has to see that one paid.
  await ctx.db.query(`UPDATE bills SET created_at = '2026-11-01T12:00:00Z' WHERE id = $1`, [
    bill.id,
  ])
  return bill.id
}

describe('a bill Leeway cannot see payments for', () => {
  it('stays overdue after its due date until it is marked paid', async () => {
    const id = await loan()
    const [open] = (await call('list_bills', {})).bills
    expect(open).toMatchObject({ status: 'overdue', nextDueDate: '2026-11-05', lastPaidDate: null })

    const paid = await call('mark_bill_paid', { id })
    expect(paid).toMatchObject({
      status: 'paid',
      nextDueDate: '2026-12-05',
      markedPaidOn: '2026-11-17',
      lastPaidDate: '2026-11-17',
      lastPaidCents: 77753,
    })
  })

  it('takes the day it was paid, when given', async () => {
    const id = await loan()
    const paid = await call('mark_bill_paid', { id, paidOn: '2026-11-06' })
    expect(paid).toMatchObject({ lastPaidDate: '2026-11-06', nextDueDate: '2026-12-05' })
  })

  it('refuses a day in the future or a bill that does not exist', async () => {
    const id = await loan()
    const future = await callError('mark_bill_paid', { id, paidOn: '2026-11-18' })
    expect(future).toMatchObject({
      code: 'invalid_input',
      message: 'A bill cannot be marked paid in the future',
    })
    expect((await callError('mark_bill_paid', { id: UNKNOWN_ID })).code).toBe('not_found')
  })

  it('shows a newer matched payment over an older mark', async () => {
    const id = await loan('lender')
    await call('mark_bill_paid', { id, paidOn: '2026-11-04' })
    const { accountId } = await insertBankAccount(ctx.db)
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-10',
      name: 'Lender payment',
      amountCents: 70000,
    })
    const [bill] = (await call('list_bills', {})).bills
    expect(bill).toMatchObject({ lastPaidDate: '2026-11-10', lastPaidCents: 70000 })
  })
})

describe('withMarkedPayment', () => {
  const row = { amountCents: 500, markedPaidOn: null, lastPaidDate: null, lastPaidCents: null }

  it('leaves a bill never marked as it is', () => {
    expect(withMarkedPayment(row)).toBe(row)
  })

  it('takes the mark as the latest payment, at the usual amount, when nothing matched', () => {
    expect(withMarkedPayment({ ...row, markedPaidOn: '2026-11-03' })).toMatchObject({
      lastPaidDate: '2026-11-03',
      lastPaidCents: 500,
    })
  })

  it('keeps a matched payment made on the marked day or later', () => {
    const matched = {
      ...row,
      markedPaidOn: '2026-11-03',
      lastPaidDate: '2026-11-03',
      lastPaidCents: 450,
    }
    expect(withMarkedPayment(matched)).toBe(matched)
  })
})
