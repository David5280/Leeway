// The next monthly charge for having an account (monthlyFees.ts), and the
// warning when it would overdraw one. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { isMonthlyFee, nextMonthlyFees, OTHER_FEES } from '../src/domain/monthlyFees.js'
import { accountCandidates } from '../src/domain/notifications/words.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const FEE = { name: 'MONTHLY SERVICE FEE', code: OTHER_FEES }
const line = (fields = {}) => ({
  ...{ accountId: 'spare', date: '2026-10-22', amountCents: 1_200, ...FEE },
  ...fields,
})

describe('isMonthlyFee', () => {
  it('goes by the words of a fee the bank files under other', () => {
    expect(isMonthlyFee(FEE)).toBe(true)
    expect(isMonthlyFee({ ...FEE, name: 'Monthly Maintenance Fee' })).toBe(true)
    expect(isMonthlyFee({ ...FEE, name: 'WIRE FEE' })).toBe(false)
    expect(isMonthlyFee({ ...FEE, code: 'BANK_FEES_ATM_FEES' })).toBe(false)
  })
})

describe('nextMonthlyFees', () => {
  const next = (lines: ReturnType<typeof line>[], today: string) =>
    nextMonthlyFees(lines, today).get('spare')

  it('is a month after the last, at what that one cost', () => {
    const lines = [line({ date: '2026-09-22', amountCents: 1_000 }), line()]
    expect(next(lines, '2026-11-17')).toEqual({ cents: 1_200, date: '2026-11-22' })
  })

  it('waits a few days for a late one, then takes it to have stopped', () => {
    expect(next([line()], '2026-11-27')).toBeDefined()
    expect(next([line()], '2026-11-28')).toBeUndefined()
  })

  it('expects none after one given back, or from other fees', () => {
    const back = line({ date: '2026-10-25', amountCents: -1_200 })
    expect(next([line(), back], '2026-11-17')).toBeUndefined()
    expect(next([line({ name: 'WIRE FEE' })], '2026-11-17')).toBeUndefined()
  })
})

describe('a low account with a monthly charge coming', () => {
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

  it('warns before it goes below zero, the same on its own page', async () => {
    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ name: 'Spare', subtype: 'checking', balanceCents: 900 },
    })
    await insertBankTransaction(ctx.db, accountId, {
      ...{ date: '2026-10-22', name: FEE.name, amountCents: 1_200 },
      ...{ primary: 'BANK_FEES', detailed: OTHER_FEES },
    })
    const alerts = await call('list_alerts')
    expect(alerts).toEqual([
      expect.objectContaining({
        ...{ kind: 'low_balance', accountId, amountCents: 900, date: '2026-11-22' },
        message:
          "Test Spare is down to $9, too little for its bank's $12 monthly charge, next around Nov 22. Add money or close the account before then.",
      }),
    ])
    expect((await call('summarize_accounts', { accountIds: [accountId] })).alerts).toEqual(alerts)
    expect(accountCandidates(alerts)[0]).toMatchObject({
      pushBody: 'Test Spare is too low for its next monthly charge.',
    })
  })
})
