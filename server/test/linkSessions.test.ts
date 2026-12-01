// The bank login window kept for a bank that sends the owner back to finish
// its sign-in (domain/linkSessions.ts), possibly in another browser, and how
// the window left open in the app learns what became of it.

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

/** Links a bank and returns its connection id. */
async function linked(): Promise<string> {
  return (await call('link_bank', { publicToken: 'public-1' })).connectionId
}

const stateOf = async (linkToken: string) => (await call('bank_login_state', { linkToken })).state

describe('the return page taking over a bank sign-in', () => {
  it('finds nothing before any window opens', async () => {
    expect(await call('resume_bank_login')).toBeNull()
  })

  it('gets the window opened to reconnect a login, naming its bank', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId })
    expect(await call('resume_bank_login')).toEqual({
      linkToken,
      connectionId,
      institutionName: 'First Platypus Bank',
    })
  })

  it('gets the window opened for a new bank, with no login yet', async () => {
    await call('create_link_token')
    expect(await call('resume_bank_login')).toEqual({
      linkToken: 'link-new',
      connectionId: null,
      institutionName: null,
    })
  })

  it('gets only the latest window, so a stale one is never reopened', async () => {
    const connectionId = await linked()
    await call('create_link_token')
    await call('create_link_token', { connectionId })
    expect(await call('resume_bank_login')).toMatchObject({ connectionId })
    const { rows } = await ctx.db.query('SELECT 1 FROM link_sessions')
    expect(rows).toHaveLength(1)
  })

  it('gets it again when the page reloads, until the sign-in is saved', async () => {
    const connectionId = await linked()
    await call('create_link_token', { connectionId })
    await call('resume_bank_login')
    expect(await call('resume_bank_login')).toMatchObject({ connectionId })
    await call('bank_reconnected', { connectionId })
    expect(await call('resume_bank_login')).toBeNull()
  })

  it('finds nothing once a new bank is saved', async () => {
    await call('create_link_token')
    await linked()
    expect(await call('resume_bank_login')).toBeNull()
  })

  it('finds nothing once the token has run out', async () => {
    await call('create_link_token')
    await ctx.db.query("UPDATE link_sessions SET created_at = now() - interval '5 hours'")
    expect(await call('resume_bank_login')).toBeNull()
  })

  it('finds nothing once the bank is removed', async () => {
    const connectionId = await linked()
    await call('create_link_token', { connectionId })
    await call('remove_connection', { id: connectionId })
    expect(await call('resume_bank_login')).toBeNull()
  })
})

describe('where a window sign-in stands, for the window left open in the app', () => {
  it('is waiting while only that window has it', async () => {
    const { linkToken } = await call('create_link_token')
    expect(await stateOf(linkToken)).toBe('waiting')
  })

  it('is resumed once the return page takes it over', async () => {
    const { linkToken } = await call('create_link_token')
    await call('resume_bank_login')
    expect(await stateOf(linkToken)).toBe('resumed')
  })

  it('is finished once the login is repaired in a window', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId })
    await call('resume_bank_login')
    await call('bank_reconnected', { connectionId })
    expect(await stateOf(linkToken)).toBe('finished')
  })

  it('stays waiting when the bank repairs the login by itself, since the window may still be open', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId })
    await handleBankWebhook(ctx, 'item-public-1', 'repaired')
    expect(await stateOf(linkToken)).toBe('waiting')
  })

  it('is gone once a newer window replaces it, or it runs out', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId })
    await call('create_link_token')
    expect(await stateOf(linkToken)).toBe('gone')
    await ctx.db.query("UPDATE link_sessions SET created_at = now() - interval '5 hours'")
    expect(await stateOf('link-new')).toBe('gone')
  })
})
