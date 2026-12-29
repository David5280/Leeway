// What Leeway expected, kept once a day (forecastDays.ts) and read back a
// week at a time, end to end. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { keepForecast } from '../src/domain/forecastDays.js'
import { CARDS, lookAhead, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { forecastOf } from '../src/domain/horizon/forecast.js'
import type { UsualPace } from '../src/domain/horizon/usualPace.js'
import { getSettings } from '../src/domain/settings.js'
import { addDays } from '../src/lib/dates.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const TODAY = '2026-11-17'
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
  ctx.setNow(new Date(`${TODAY}T18:00:00Z`))
})

const keep = async () => keepForecast(ctx.db, await getSettings(ctx.db), TODAY, ctx.now())

/** Paid $2,100 every two weeks, spending $500 a month and owing $5,000 on a card at 24%. */
async function owingOwner() {
  const checking = await insertBankAccount(ctx.db, { subtype: 'checking', balanceCents: 300_000 })
  await insertPaychecks(ctx.db, checking.accountId, BIWEEKLY, 210_000)
  for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
    const spent = { date, name: 'ACME STORE', amountCents: 50_000 }
    await insertBankTransaction(ctx.db, checking.accountId, spent)
  }
  const card = await insertBankAccount(ctx.db, { type: 'credit', balanceCents: 500_000 })
  await call('update_account', { id: card.accountId, aprPercent: 24 })
  return card.accountId
}

describe('forecastOf', () => {
  const facts: AheadFacts = {
    debts: [],
    payoffOrder: 'rate',
    minimumsOnly: false,
    monthlyCents: 50_000,
    costs: [],
    endings: [],
    goals: [
      {
        id: 'trip',
        name: 'Trip',
        remainingCents: 100_000,
        setAsideMonthlyCents: 0,
        sharePercent: 100,
      },
    ],
  }
  const choice = { order: [CARDS, 'trip'], toCardsCents: 0, toGoalsCents: 0 }
  const plan = lookAhead(facts, choice)
  const ahead = { facts, choice, plan }

  it('gives each goal the month it is done, on the plan alone when no month is usual yet', () => {
    expect(forecastOf({ today: TODAY, ahead: { ...ahead, usual: null } })).toEqual({
      owedCents: 0,
      planMonthlyCents: 50_000,
      plan: { [CARDS]: '2026-11-01', trip: '2027-01-01' },
      usualMonthlyCents: null,
      usual: null,
    })
  })

  it('has no dates at a pace that leaves nothing, but says what it leaves', () => {
    const usual = { ...({} as UsualPace), monthlyCents: -2_000, plan: null, swing: null }
    expect(forecastOf({ today: TODAY, ahead: { ...ahead, usual } })).toMatchObject({
      usualMonthlyCents: -2_000,
      usual: null,
    })
  })
})

describe('keeping a forecast', () => {
  it('keeps today once, as get_horizon has it, and never changes it', async () => {
    const cardId = await owingOwner()
    expect(await keep()).toBe(true)
    const [kept] = await call('get_forecast_history')
    expect(kept).toEqual({ day: TODAY, ...forecastOf(await call('get_horizon')) })
    expect(kept!.owedCents).toBe(500_000)
    expect(kept!.plan[CARDS]).toMatch(/^20\d\d-\d\d-01$/)
    expect(kept!.usual![CARDS]).toMatch(/^20\d\d-\d\d-01$/)

    await ctx.db.query('UPDATE accounts SET balance_cents = 100000 WHERE id = $1', [cardId])
    expect(await keep()).toBe(false)
    expect(await call('get_forecast_history')).toEqual([kept])
  })

  it('keeps nothing with nothing to plan from', async () => {
    expect(await keep()).toBe(false)
    expect(await call('get_forecast_history')).toEqual([])
  })
})

describe('get_forecast_history', () => {
  it('gives the latest of each week back from today, oldest first, for half a year', async () => {
    const forecast = JSON.stringify({ owedCents: 1, plan: {}, usual: null })
    // Today, two in the week before it, one five weeks back, and one too old.
    for (const back of [0, 7, 9, 35, 26 * 7]) {
      await ctx.db.query('INSERT INTO forecast_days (day, forecast) VALUES ($1, $2)', [
        addDays(TODAY, -back),
        forecast,
      ])
    }
    const days = (await call('get_forecast_history')).map(({ day }) => day)
    expect(days).toEqual([addDays(TODAY, -35), addDays(TODAY, -7), TODAY])
  })
})
