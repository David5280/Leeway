// Bank fees nobody has to pay (avoidableFees.ts), alone and read from stored
// data through get_avoidable_fees. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { avoidableFeesOf, type FeeLine } from '../src/domain/avoidableFees.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const NAMES = new Map([
  ['spare', 'Spare Checking'],
  ['card', 'Acme Card'],
])
const SPAN = { since: '2025-11-17', today: '2026-11-17' }

const line = (fields: Partial<FeeLine>): FeeLine => ({
  accountId: 'card',
  date: '2026-11-01',
  name: 'FEE',
  amountCents: 3_000,
  code: 'BANK_FEES_LATE_FEES',
  ...fields,
})
const monthly = {
  accountId: 'spare',
  name: 'MONTHLY SERVICE FEE',
  code: 'BANK_FEES_OTHER_BANK_FEES',
}

describe('avoidableFeesOf', () => {
  it('adds each kind up by account, the dearest first, and says which still come', () => {
    const lines = [
      line({ date: '2026-02-20' }),
      line({ date: '2026-05-20' }),
      ...['2026-09-22', '2026-10-22', '2026-08-22'].map((date) =>
        line({ ...monthly, date, amountCents: 1_500 }),
      ),
    ]
    expect(avoidableFeesOf(lines, NAMES, SPAN)).toEqual({
      since: SPAN.since,
      totalCents: 10_500,
      fees: [
        {
          ...{ kind: 'late', accountId: 'card', accountName: 'Acme Card', totalCents: 6_000 },
          ...{ count: 2, lastOn: '2026-05-20', still: false },
        },
        {
          ...{ kind: 'monthly', accountId: 'spare', accountName: 'Spare Checking' },
          ...{ totalCents: 4_500, count: 3, lastOn: '2026-10-22', still: true },
        },
      ],
    })
  })

  it('takes off what the bank gave back, and leaves out a fee given back whole', () => {
    const back = line({ date: '2026-11-03', amountCents: -3_000 })
    expect(avoidableFeesOf([line({}), back], NAMES, SPAN).fees).toEqual([])
    const [late] = avoidableFeesOf([line({}), line({ date: '2026-06-01' }), back], NAMES, SPAN).fees
    expect(late).toMatchObject({ totalCents: 3_000, count: 2, lastOn: '2026-11-01' })
  })

  it('leaves out interest, a yearly card fee and what it cannot name', () => {
    const lines = [
      line({ code: 'BANK_FEES_INTEREST_CHARGE' }),
      line({ ...monthly, name: 'ANNUAL MEMBERSHIP FEE' }),
      line({ code: null }),
    ]
    expect(avoidableFeesOf(lines, NAMES, SPAN)).toMatchObject({ totalCents: 0, fees: [] })
  })
})

describe('get_avoidable_fees', () => {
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

  it('reads the last twelve months, up to today', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'Checking', subtype: 'checking' })
    const fee = {
      ...{ name: 'ATM FEE', amountCents: 300 },
      ...{ primary: 'BANK_FEES', detailed: 'BANK_FEES_ATM_FEES' },
    }
    for (const date of ['2025-11-16', '2025-11-17', '2026-11-17']) {
      await insertBankTransaction(ctx.db, accountId, { ...fee, date })
    }
    expect(await call('get_avoidable_fees')).toEqual({
      since: '2025-11-17',
      totalCents: 600,
      fees: [
        {
          ...{ kind: 'atm', accountId, accountName: 'Test Checking', totalCents: 600 },
          ...{ count: 2, lastOn: '2026-11-17', still: true },
        },
      ],
    })
  })
})
