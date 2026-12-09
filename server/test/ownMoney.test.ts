// The owner's own money moved through a payment app: a Zelle from their own
// account at another bank. A payment to or from a name the owner gave
// (update_settings yourNames), or one they said was them (file_as_own_money),
// is a transfer, never spending or income; other people's stay as they were,
// a namesake who only shares the surname too. Every name and amount is made up.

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

/** This month's money in, as monthly totals count it. */
const incomeCents = async () =>
  (await call('get_monthly_totals', { months: 2 })).months.at(-1)!.incomeCents

/** Jane's own Zelles both ways, and payments from a friend and a namesake, filed by the bank. */
async function janesPayments(): Promise<string> {
  await call('create_category', { name: 'From people', kind: 'income', providerCategories: [IN] })
  const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760, '2026-11-05')
  await zelle('Zelle payment to Jane  Doe. 67890', 5_000, '2026-11-04')
  await zelle('Zelle payment from JOHN ROE 24680', -2_000)
  await zelle('Zelle payment from MARY DOE 13579', -1_000, '2026-11-02')
  await recategorize(ctx.db)
  return mine
}

describe('the owner’s names', () => {
  it('file every payment to or from them as a transfer as soon as they are given', async () => {
    await janesPayments()
    expect(await incomeCents()).toBe(11_760)
    await call('update_settings', { yourNames: ['Jane Doe'] })
    expect(await filedAs()).toEqual([
      ['From Jane Doe', 'Transfers'],
      ['To Jane Doe.', 'Transfers'],
      ['From John Roe', 'From people'],
      // The same surname is someone else.
      ['From Mary Doe', 'From people'],
    ])
    expect(await incomeCents()).toBe(3_000)
  })

  it('file them back as they were when the name is taken out', async () => {
    await janesPayments()
    await call('update_settings', { yourNames: ['Jane Doe'] })
    await call('update_settings', { yourNames: [] })
    expect((await filedAs()).slice(0, 2)).toEqual([
      ['From Jane Doe', 'From people'],
      ['To Jane Doe.', null],
    ])
    expect(await incomeCents()).toBe(11_760)
  })
})

describe('file_as_own_money', () => {
  it('adds the name a payment shows to the owner’s names, so every one to or from it files as a transfer', async () => {
    const mine = await janesPayments()
    const filed = await call('file_as_own_money', { id: mine })
    expect(filed).toEqual({ yourNames: ['Jane Doe'], recategorized: 2 })
    expect((await call('get_settings')).yourNames).toEqual(['Jane Doe'])
    expect(await incomeCents()).toBe(3_000)
  })

  it('keeps a name once however often the owner says so, in the transfer category they have', async () => {
    const moves = await call('create_category', { name: 'Moves', kind: 'transfer' })
    await call('update_settings', { yourNames: ['jane doe'] })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    await recategorize(ctx.db, [mine])
    const again = await call('file_as_own_money', { id: mine })
    expect(again).toEqual({ yourNames: ['jane doe'], recategorized: 0 })
    const { transactions } = await call('list_transactions', {})
    expect(transactions[0]!.categoryId).toBe(moves.id)
  })

  it('learns another way an app writes the owner’s name', async () => {
    await call('update_settings', { yourNames: ['Jane Doe'] })
    const initials = await zelle('Zelle payment from J DOE 12345', -8_760)
    const filed = await call('file_as_own_money', { id: initials })
    expect(filed.yourNames).toEqual(['Jane Doe', 'J Doe'])
  })

  it('refuses a payment that names no person, one that is not there, and an eleventh name', async () => {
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
    const ten = Array.from({ length: 10 }, (_, i) => `Name ${String.fromCharCode(65 + i)}`)
    await call('update_settings', { yourNames: ten })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    expect((await callError('file_as_own_money', { id: mine })).code).toBe('conflict')
  })

  it('leaves the payment unsorted, never income, when every transfer name is taken', async () => {
    await call('create_category', { name: 'Transfers', kind: 'expense' })
    await call('create_category', { name: 'Transfers between accounts', kind: 'expense' })
    const mine = await zelle('Zelle payment from JANE DOE 12345', -8_760)
    await call('file_as_own_money', { id: mine })
    expect(await filedAs()).toEqual([['From Jane Doe', null]])
    expect(await incomeCents()).toBe(0)
  })
})
