// Where the emergency fund lives: the accounts its card counts. A household
// with two checking accounts and no savings account has no home for it until
// the owner picks one; the picked account then leaves safe to spend and counts
// as money put by. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { AppContext } from '../src/context.js'
import { readFundHome } from '../src/domain/emergencyGoal.js'
import { fundHome, fundStanding, type EmergencyFundView } from '../src/domain/emergencyView.js'
import { putByAccountIds } from '../src/domain/playbook/progressFacts.js'
import { NO_HOME } from '../src/domain/profile/insights.js'
import { getSettings } from '../src/domain/settings.js'
import { actionCaller } from './actionCaller.js'
import { filed, MONTHS } from './fixtures/emergency.js'
import { createTestContext, insertBankAccount, resetData } from './helpers.js'

// The test clock reads 2026-11-19 at noon in Denver.
const TODAY = '2026-11-19'
let ctx: AppContext
const caller = actionCaller(() => ctx)
const { call } = caller

beforeAll(async () => {
  ctx = await createTestContext({ now: new Date('2026-11-19T19:00:00Z') })
})
afterAll(async () => {
  await ctx.db.end()
})
beforeEach(async () => {
  await resetData(ctx.db)
  await ctx.db.query(`UPDATE settings SET data = '{"timeZone": "America/Denver"}'`)
})

/** $4,000 in main checking, $200 in a second one, and three months of rent. */
async function twoCheckings() {
  const main = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 400_000 })
  const second = await insertBankAccount(ctx.db, {
    name: 'Second Checking',
    subtype: 'checking',
    balanceCents: 20_000,
  })
  const rent = await call('create_category', { name: 'Rent' })
  for (const month of MONTHS) await filed(ctx.db, main.accountId, rent.id, `${month}-03`, 200_000)
  return { main: main.accountId, second: second.accountId }
}

const home = async () => readFundHome(ctx.db, await getSettings(ctx.db), TODAY)
const digest = async () => (await call('get_financial_profile')).digest

describe('fundHome and fundStanding', () => {
  it('finds no home and nothing saved before the fund can be read', () => {
    expect(fundHome(null)).toEqual({ accountIds: [], homed: false })
    expect(fundStanding(null)).toBeNull()
  })

  it('counts a fund the owner keeps by hand as homed, with no account of its own', () => {
    const view = {
      counts: 'hand',
      accounts: [],
      savedCents: 50_000,
    } as unknown as EmergencyFundView
    expect(fundHome(view)).toEqual({ accountIds: [], homed: true })
    expect(fundStanding(view)).toEqual({ savedCents: 50_000, homed: true })
  })
})

describe('a fund with no savings account to hold it', () => {
  it('reads $0 saved and says where to keep it, in the profile and the digest', async () => {
    await twoCheckings()
    expect(await home()).toEqual({ accountIds: [], homed: false })
    const text = await digest()
    expect(text).toContain(NO_HOME)
    expect(text).not.toMatch(/emergency fund: not known/i)
  })

  it('takes a checking account picked for it out of safe to spend and counts it as put by', async () => {
    const { main, second } = await twoCheckings()
    expect((await call('get_cash_flow')).cashCents).toBe(420_000)
    await call('start_emergency_fund')
    await call('change_emergency_fund', { accountIds: [second] })

    expect(await home()).toEqual({ accountIds: [second], homed: true })
    expect((await call('get_cash_flow')).cashCents).toBe(400_000)
    const accounts = [
      { id: main, kind: 'checking' as const },
      { id: second, kind: 'checking' as const },
    ]
    const settings = await getSettings(ctx.db)
    expect(await putByAccountIds(ctx.db, settings, TODAY, accounts)).toEqual([second])
    expect(await digest()).not.toContain(NO_HOME)
  })
})
