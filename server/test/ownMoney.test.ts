// A payment between people that the owner says was them (file_as_own_money):
// a Zelle from their own account at another bank. Every payment to or from
// that name becomes a transfer, never spending or income; other people's stay
// as they were. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { recategorize } from '../src/domain/categorize.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

let ctx: AppContext
const caller = actionCaller(() => ctx)
const { call, callError } = caller

beforeAll(async () => {
  ctx = await createTestContext({ now: new Date('2026-11-19T19:00:00Z') })
})
afterAll(async () => {
  await ctx.db.end()
})

const IN = 'TRANSFER_IN_TRANSFER_IN_FROM_APPS'
const OUT = 'TRANSFER_OUT_TRANSFER_OUT_FROM_APPS'
let accountId: string

beforeEach(async () => {
  await resetData(ctx.db)
  accountId = (await insertBankAccount(ctx.db)).accountId
})

/** A Zelle line the way a bank writes it: in when the amount is negative. */
const zelle = (name: string, amountCents: number, date = '2026-11-03') =>
  insertBankTransaction(ctx.db, accountId, {
    date,
    name,
    amountCents,
    primary: amountCents < 0 ? 'TRANSFER_IN' : 'TRANSFER_OUT',
    detailed: amountCents < 0 ? IN : OUT,
  })

/** Each listed transaction's shown name with its category's name. */
async function filedAs() {
  const [{ transactions }, categories] = await Promise.all([
    call('list_transactions', {}),
    call('list_categories'),
  ])
  const names = new Map(categories.map((c) => [c.id, c.name]))
  return transactions.map((tx) => [tx.displayName, names.get(tx.categoryId ?? '') ?? null])
}

describe('file_as_own_money', () => {
  it('files every payment to or from the name as a transfer, and no one else’s', async () => {
    await call('create_category', { name: 'From people', kind: 'income', providerCategories: [IN] })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    await zelle('Zelle payment to JANE DOE 67890', 5_000, '2026-11-02')
    await zelle('Zelle payment from JOHN ROE 24680', -2_000, '2026-11-01')
    await recategorize(ctx.db)
    const before = await call('get_monthly_totals', { months: 2 })
    expect(before.months.at(-1)!.incomeCents).toBe(10_760)

    const filed = await call('file_as_own_money', { id: mine })
    expect(filed.rule).toMatchObject({
      pattern: 'Jane Doe',
      matchType: 'contains',
      reads: 'shown_name',
      position: 0,
    })
    expect(filed.recategorized).toBe(2)
    expect(await filedAs()).toEqual([
      ['From Jane Doe', 'Transfers'],
      ['To Jane Doe', 'Transfers'],
      ['From John Roe', 'From people'],
    ])
    // Only the other person's money still counts as coming in.
    const after = await call('get_monthly_totals', { months: 2 })
    expect(after.months.at(-1)!.incomeCents).toBe(2_000)
  })

  it('keeps one rule however often the owner says so, in the transfer category they have', async () => {
    const moves = await call('create_category', { name: 'Moves', kind: 'transfer' })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    const first = await call('file_as_own_money', { id: mine })
    const again = await call('file_as_own_money', { id: mine })
    expect(again.rule.id).toBe(first.rule.id)
    expect(first.rule.categoryId).toBe(moves.id)
    expect(again.recategorized).toBe(0)
    expect(await call('list_rules')).toHaveLength(1)
  })

  it('refuses a payment that names no person, and one that is not there', async () => {
    const shop = await insertBankTransaction(ctx.db, accountId, {
      date: '2026-11-03',
      name: 'Corner Grocer',
      amountCents: 4_000,
    })
    expect((await callError('file_as_own_money', { id: shop })).message).toBe(
      'Only a payment to or from a named person can be yours',
    )
    const missing = '00000000-0000-4000-8000-000000000000'
    expect((await callError('file_as_own_money', { id: missing })).code).toBe('not_found')
  })

  it('needs somewhere to file it when every transfer name is taken', async () => {
    await call('create_category', { name: 'Transfers', kind: 'expense' })
    await call('create_category', { name: 'Transfers between accounts', kind: 'expense' })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    expect((await callError('file_as_own_money', { id: mine })).code).toBe('conflict')
  })
})
