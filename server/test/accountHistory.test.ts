import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AccountHistory } from '../src/domain/accountHistory.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

describe('get_account_history', () => {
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

  /** The balances recorded for an account, in place of any it was made with. */
  async function record(accountId: string, balances: Record<string, number>) {
    await ctx.db.query('DELETE FROM balance_history WHERE account_id = $1', [accountId])
    for (const [day, cents] of Object.entries(balances)) {
      await ctx.db.query(
        'INSERT INTO balance_history (account_id, day, balance_cents) VALUES ($1, $2, $3)',
        [accountId, day, cents],
      )
    }
  }

  const read = (accountId: string, days = 30) =>
    call('get_account_history', { accountId, days }) as Promise<AccountHistory>

  it('walks a bank balance back through its transactions, and says where that ends', async () => {
    const { accountId } = await insertBankAccount(ctx.db)
    await record(accountId, { '2026-11-10': 50_000, '2026-11-12': 45_000 })
    await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-08',
      name: 'Rent',
      amountCents: 20_000,
    })
    expect(await read(accountId)).toEqual({
      accountId,
      points: [
        { date: '2026-11-07', balanceCents: 70_000 },
        { date: '2026-11-08', balanceCents: 50_000 },
        { date: '2026-11-10', balanceCents: 50_000 },
        { date: '2026-11-12', balanceCents: 45_000 },
      ],
      estimatedBefore: '2026-11-10',
    })
  })

  it('opens on the balance already held when the days asked for start', async () => {
    const { accountId } = await insertBankAccount(ctx.db)
    await record(accountId, { '2026-09-01': 10_000, '2026-11-15': 12_000 })
    expect(await read(accountId, 7)).toMatchObject({
      points: [
        { date: '2026-11-10', balanceCents: 10_000 },
        { date: '2026-11-15', balanceCents: 12_000 },
      ],
      estimatedBefore: null,
    })
  })

  it('makes up nothing for an account that moves without transactions', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { type: 'investment' })
    await record(accountId, { '2026-11-15': 900_000 })
    expect(await read(accountId)).toEqual({
      accountId,
      points: [{ date: '2026-11-15', balanceCents: 900_000 }],
      estimatedBefore: null,
    })
  })

  it('is empty before any balance, and refuses an account that is gone', async () => {
    const { accountId } = await insertBankAccount(ctx.db)
    await record(accountId, {})
    expect(await read(accountId)).toEqual({ accountId, points: [], estimatedBefore: null })
    await expect(read('aaaaaaaa-0000-4000-8000-000000000001')).rejects.toThrow('Account not found')
  })
})
