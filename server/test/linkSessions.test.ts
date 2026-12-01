// The bank login window kept for a bank that sends the owner back to finish
// its sign-in (domain/linkSessions.ts), possibly in another browser.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { handleBankWebhook } from '../src/domain/connections.js'
import { actionCaller } from './actionCaller.js'
import { FakeBank } from './fakeBank.js'
import { createTestContext, resetData } from './helpers.js'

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
  ctx.bank = new FakeBank()
  ctx.config.publicUrl = null
})

/** Links a bank and returns its connection id; linking clears any window left open. */
async function linked(): Promise<string> {
  return (await call('link_bank', { publicToken: 'public-1' })).connectionId
}

describe('a bank sign-in waiting to be finished', () => {
  it('is nothing before any window opens', async () => {
    expect(await call('pending_bank_login')).toBeNull()
  })

  it('is the window opened to reconnect a login, naming its bank', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId })
    expect(await call('pending_bank_login')).toEqual({
      linkToken,
      connectionId,
      institutionName: 'First Platypus Bank',
    })
  })

  it('is the window opened for a new bank, with no login yet', async () => {
    await call('create_link_token')
    expect(await call('pending_bank_login')).toEqual({
      linkToken: 'link-new',
      connectionId: null,
      institutionName: null,
    })
  })

  it('is only the latest window, so a stale one is never reopened', async () => {
    const connectionId = await linked()
    await call('create_link_token')
    await call('create_link_token', { connectionId })
    expect(await call('pending_bank_login')).toMatchObject({ connectionId })
  })

  it('is cleared once the login is repaired in the window', async () => {
    const connectionId = await linked()
    await call('create_link_token', { connectionId })
    await call('bank_reconnected', { connectionId })
    expect(await call('pending_bank_login')).toBeNull()
  })

  it('stays when the bank repairs the login by itself, since the window may still be open', async () => {
    const connectionId = await linked()
    await call('create_link_token', { connectionId })
    await handleBankWebhook(ctx, 'item-public-1', 'repaired')
    expect(await call('pending_bank_login')).toMatchObject({ connectionId })
  })

  it('is cleared once a new bank is saved', async () => {
    await call('create_link_token')
    await linked()
    expect(await call('pending_bank_login')).toBeNull()
  })

  it('is nothing once its token has run out', async () => {
    await call('create_link_token')
    await ctx.db.query("UPDATE link_sessions SET created_at = now() - interval '5 hours'")
    expect(await call('pending_bank_login')).toBeNull()
  })

  it('goes with the bank when the bank is removed', async () => {
    const connectionId = await linked()
    await call('create_link_token', { connectionId })
    await call('remove_connection', { id: connectionId })
    expect(await call('pending_bank_login')).toBeNull()
  })
})
