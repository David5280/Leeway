import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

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

// A well-formed id that matches no account.
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

describe('account names', () => {
  it('tells apart two accounts with the same name, the same way everywhere', async () => {
    await insertBankAccount(ctx.db, { name: 'CHECKING', mask: '1111' })
    const { accountId: second } = await insertBankAccount(ctx.db, {
      name: 'CHECKING',
      mask: '2222',
      balanceCents: -500,
    })
    await insertBankTransaction(ctx.db, second, {
      date: '2026-11-10',
      name: 'Shop',
      amountCents: 900,
    })

    const names = (await call('list_accounts')).map((account) => account.name)
    expect(names.sort()).toEqual(['Test Checking', 'Test Checking (Second Bank Account)'])
    const [transaction] = (await call('list_transactions', {})).transactions
    expect(transaction!.accountName).toBe('Test Checking (Second Bank Account)')
    const [alert] = await call('list_alerts')
    expect(alert!.message).toBe('Test Checking (Second Bank Account) is overdrawn by $5.')
  })

  it('keeps a name once given, when an account with the same name is added', async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'CHECKING' })
    const nameOf = async (id: string) =>
      (await call('list_accounts')).find((account) => account.id === id)!.name
    expect(await nameOf(accountId)).toBe('Test Checking')
    const { accountId: added } = await insertBankAccount(ctx.db, { name: 'CHECKING' })
    expect(await nameOf(accountId)).toBe('Test Checking')
    expect(await nameOf(added)).toBe('Test Checking (Second Bank Account)')
  })

  it("names a card by the bank's official name for it", async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'CREDIT CARD' })
    await ctx.db.query(`UPDATE accounts SET official_name = 'Sapphire Preferred' WHERE id = $1`, [
      accountId,
    ])
    const [account] = await call('list_accounts')
    expect(account!.name).toBe('Test Sapphire Preferred')
  })
})

describe('account edge cases', () => {
  it("goes back to Leeway's name for the account when the owner's is cleared", async () => {
    const { accountId } = await insertBankAccount(ctx.db, { name: 'TOTAL CHECKING' })
    await call('update_account', { id: accountId, displayName: 'Bills' })

    const cleared = await call('update_account', { id: accountId, displayName: null })

    // The helper's bank is "Test Bank", so the account reads "Test Total Checking".
    expect(cleared).toMatchObject({
      name: 'Test Total Checking',
      nickname: null,
      bankName: 'TOTAL CHECKING',
    })
  })

  it('names the bank-owned fields it refuses to change', async () => {
    const { accountId } = await insertBankAccount(ctx.db)
    const error = await callError('update_account', {
      id: accountId,
      type: 'credit',
      creditLimitCents: 100,
    })
    expect(error.message).toBe(
      'creditLimitCents, type come from the bank for linked accounts and cannot be edited',
    )
  })

  it('lets a manual account change type, limit and subtype, and clear them again', async () => {
    const card = await call('create_account', {
      name: 'Store card',
      type: 'other',
      balanceCents: 0,
    })

    const changed = await call('update_account', {
      id: card.id,
      type: 'credit',
      subtype: 'store',
      creditLimitCents: 50000,
    })
    expect(changed).toMatchObject({ type: 'credit', subtype: 'store', creditLimitCents: 50000 })

    const cleared = await call('update_account', {
      id: card.id,
      subtype: null,
      creditLimitCents: null,
    })
    expect(cleared).toMatchObject({ type: 'credit', subtype: null, creditLimitCents: null })
  })

  it("keeps the owner's words about an account until they take them off", async () => {
    const plan = await call('create_account', { name: 'IRA', type: 'investment', balanceCents: 0 })
    expect(plan.note).toBeNull()

    const said = await call('update_account', { id: plan.id, note: '  My old 401(k) ' })
    expect(said.note).toBe('My old 401(k)')
    // Changing something else leaves the words alone.
    expect((await call('update_account', { id: plan.id, displayName: 'Old IRA' })).note).toBe(
      'My old 401(k)',
    )
    expect((await call('update_account', { id: plan.id, note: null })).note).toBeNull()
  })

  it('reports an unknown account as not found', async () => {
    const error = await callError('update_account', { id: UNKNOWN_ID, hidden: true })
    expect(error).toMatchObject({ code: 'not_found', message: 'Account not found' })
    expect((await callError('delete_account', { id: UNKNOWN_ID })).code).toBe('not_found')
  })
})
