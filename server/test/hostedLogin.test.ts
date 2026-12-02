// A bank sign-in on Plaid's hosted page, as the app sees it: asking for the
// page, then asking how it went (domain/hostedLogin.ts).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { actionCaller } from './actionCaller.js'
import { FakeBank } from './fakeBank.js'
import { createTestContext, resetData } from './helpers.js'

let ctx: AppContext
let bank: FakeBank
const { call } = actionCaller(() => ctx)

beforeAll(async () => {
  ctx = await createTestContext()
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  bank = new FakeBank()
  ctx.bank = bank
  ctx.config.publicUrl = null
})

const link = {
  publicToken: 'public-1',
  institution: { id: 'ins_1', name: 'First Platypus Bank' },
  accounts: [{ name: 'Checking', mask: '1234' }],
}

/** Links a bank and returns its connection id. */
async function linked(): Promise<string> {
  return (await call('link_bank', { publicToken: 'public-0' })).connectionId
}

const resultOf = (linkToken: string) => call('hosted_bank_login', { linkToken })

describe('opening the hosted page', () => {
  it('gives its address only when asked for it', async () => {
    expect(await call('create_link_token', { hosted: true })).toEqual({
      linkToken: 'link-new',
      hostedLinkUrl: 'https://hosted.example/link-new',
    })
    expect(bank.linkTokenRequests.at(-1)).toMatchObject({ hosted: true })

    expect(await call('create_link_token')).toEqual({ linkToken: 'link-new', hostedLinkUrl: null })
    expect(bank.linkTokenRequests.at(-1)).not.toHaveProperty('hosted')
  })
})

describe('asking how the hosted sign-in went', () => {
  it("passes on Plaid's answer while it is going, closed or linked", async () => {
    const { linkToken } = await call('create_link_token', { hosted: true })
    expect(await resultOf(linkToken)).toEqual({ status: 'waiting' })
    bank.hostedResult = { status: 'exited' }
    expect(await resultOf(linkToken)).toEqual({ status: 'exited' })
    bank.hostedResult = { status: 'finished', link }
    expect(await resultOf(linkToken)).toEqual({ status: 'linked', link })
    expect(bank.hostedReads).toEqual([linkToken, linkToken, linkToken])
  })

  it('counts a reconnect Plaid finished without a new token as repaired', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId, hosted: true })
    bank.hostedResult = { status: 'finished', link: null }
    expect(await resultOf(linkToken)).toEqual({ status: 'reconnected' })
  })

  it('never counts a new bank without a token as linked', async () => {
    const { linkToken } = await call('create_link_token', { hosted: true })
    bank.hostedResult = { status: 'finished', link: null }
    expect(await resultOf(linkToken)).toEqual({ status: 'exited' })
  })

  it('says it was saved once the reconnect is saved, without asking Plaid', async () => {
    const connectionId = await linked()
    const { linkToken } = await call('create_link_token', { connectionId, hosted: true })
    await call('bank_reconnected', { connectionId })
    expect(await resultOf(linkToken)).toEqual({ status: 'saved' })
    expect(bank.hostedReads).toEqual([])
  })

  it('never asks Plaid about a token this app did not open, or one replaced since', async () => {
    expect(await resultOf('someone-elses-token')).toEqual({ status: 'gone' })
    const first = await call('create_link_token', { hosted: true })
    const connectionId = await linked()
    await call('create_link_token', { connectionId, hosted: true })
    expect(await resultOf(first.linkToken)).toEqual({ status: 'gone' })
    expect(bank.hostedReads).toEqual([])
  })

  it('reports a failed check as a bank error', async () => {
    const { linkToken } = await call('create_link_token', { hosted: true })
    bank.failNext = new Error('Plaid is down')
    await expect(resultOf(linkToken)).rejects.toMatchObject({ code: 'bank_error' })
  })
})
