// What a raise could do (horizon/raise.ts), on months that change
// (changedMonth.ts), then read from stored data through try_raise. Every
// name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CARDS, lookAhead, lookAtUsual, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { livingOnLess, monthsWith, stopYearsIf } from '../src/domain/horizon/changedMonth.js'
import { coveredShare, raiseWays, type RaiseWay } from '../src/domain/horizon/raise.js'
import type { RetirementInput } from '../src/domain/retirement/plan.js'
import { LAST_STOP_AGE, paysAt, stopYears } from '../src/domain/retirement/stopping.js'
import { actionCaller } from './actionCaller.js'
import { BIWEEKLY, insertPaychecks } from './fixtures/pay.js'
import { retirement } from './fixtures/profile.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const RAISE = 50_000

/** A $2,000 card, $500 a month free on the budgets and `usualCents` really left. */
const monthsAhead = (usualCents: number | null = 20_000) => {
  const facts: AheadFacts = {
    ...{ debts: [CARD], payoffOrder: 'rate', minimumsOnly: false },
    ...{ monthlyCents: 50_000, costs: [], endings: [], goals: [] },
  }
  const usual = usualCents === null ? null : { monthlyCents: usualCents }
  return { facts, choice: { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }, usual }
}

/** An owner of 40 with savings of $100,000 who lives on $4,000 a month and plans to stop at 65. */
const saver = (
  fields: Partial<RetirementInput> = {},
  birthYear: number | null = 1986,
): RetirementInput =>
  retirement(
    {
      ...{ retirementCents: 10_000_000, foundMonthlyContributionCents: 50_000 },
      ...{ usualMonthlySpendingCents: 400_000, pensions: [], paystubKnown: true },
      ...fields,
    },
    { birthYear, retirementAge: 65 },
  ).facts

const waysOf = (livedCents = 25_000, facts = {}) =>
  raiseWays({ ahead: monthsAhead(), retirement: saver(), ...facts }, RAISE, livedCents)

describe('monthsWith', () => {
  it('adds to what a usual month leaves, or to the plan while none is known', () => {
    const lived = monthsAhead()
    expect(monthsWith(lived, 10_000)).toEqual(lookAtUsual(lived.facts, 30_000, lived.choice))
    const planned = monthsAhead(null)
    const more = { ...planned.facts, monthlyCents: 60_000 }
    expect(monthsWith(planned, 10_000)).toEqual(lookAhead(more, planned.choice))
  })

  it('has no months to show while more goes out than comes in', () => {
    expect(monthsWith(monthsAhead(-20_000), 10_000)).toBeNull()
  })
})

describe('stopYearsIf', () => {
  const at65 = (years: ReturnType<typeof stopYears>) => years.find((year) => year.age === 65)!

  it('saves what is freed from today while there is no plan', () => {
    const change = { freedCents: 30_000, lessCents: 0 }
    const goingIn = { extraMonthlyCents: 30_000, free: [] }
    expect(stopYearsIf(saver(), null, change)).toEqual(stopYears(saver(), goingIn, LAST_STOP_AGE))
  })

  it('saves it only once the debts are gone when there is one', () => {
    const change = { freedCents: 30_000, lessCents: 0 }
    const [planned, atOnce] = [monthsAhead(0), null].map((ahead) =>
      at65(stopYearsIf(saver(), ahead, change)),
    )
    expect(paysAt(planned!)).toBeLessThan(paysAt(atOnce!))
  })

  it('counts on the budgets while no usual month is known', () => {
    const change = { freedCents: 0, lessCents: 0 }
    const [planned, lived] = [monthsAhead(null), monthsAhead()].map((ahead) =>
      at65(stopYearsIf(saver(), ahead, change)),
    )
    expect(paysAt(planned!)).toBeGreaterThan(paysAt(lived!))
  })

  it('leaves spending unknown when it is', () => {
    const unknown = saver({ usualMonthlySpendingCents: null })
    expect(livingOnLess(unknown, 5_000).usualMonthlySpendingCents).toBeNull()
  })
})

describe('raiseWays', () => {
  it('covers less living on all of it than with no raise, and most keeping it all', () => {
    const ways = waysOf()!
    expect(ways.map((way) => way.id)).toEqual(['none', 'all', 'some', 'keep'])
    const [none, all, some, keep] = ways.map(coveredShare)
    expect(all!).toBeLessThan(none!)
    expect(some!).toBeGreaterThan(all!)
    expect(keep!).toBeGreaterThan(some!)
  })

  it('counts what is lived on as wanted later too, and what is kept only once', () => {
    const [none, all, some, keep] = waysOf()!
    expect([none, all, some, keep].map((way) => way!.needCents)).toEqual([
      ...[400_000, 450_000, 425_000, 400_000],
    ])
    expect(all!.paysCents).toBe(none!.paysCents)
  })

  it('pays the debts off sooner with what is kept, and no sooner with what is lived on', () => {
    const [none, all, some, keep] = waysOf()!.map((way) => way.debtsGoneIn!)
    expect(all).toBe(none)
    expect(some!).toBeLessThan(none!)
    expect(keep!).toBeLessThan(some!)
  })

  it('says each way once when the part chosen is all of it or none', () => {
    expect(waysOf(0)!.map((way) => way.id)).toEqual(['none', 'all', 'keep'])
    expect(waysOf(RAISE)!.map((way) => way.id)).toEqual(['none', 'all', 'keep'])
  })

  it('has none while an age or a living cost is missing', () => {
    expect(waysOf(0, { retirement: saver({}, null) })).toBeNull()
    const unspent = saver({ usualMonthlySpendingCents: null })
    expect(waysOf(0, { retirement: unspent })).toBeNull()
  })

  it('knows no end to debts a month never gets to', () => {
    expect(waysOf(0, { ahead: monthsAhead(-60_000) })![0]!.debtsGoneIn).toBeNull()
  })
})

describe('coveredShare', () => {
  it('is never more than all of it', () => {
    const way = (paysCents: number) => ({ paysCents, needCents: 400_000 }) as RaiseWay
    expect(coveredShare(way(100_000))).toBe(0.25)
    expect(coveredShare(way(900_000))).toBe(1)
  })
})

describe('try_raise', () => {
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

  /** $3,000 in checking, $2,100 every two weeks and $500 a month of spending. */
  async function paidOwner(): Promise<void> {
    const { accountId } = await insertBankAccount(ctx.db, {
      ...{ subtype: 'checking', balanceCents: 300_000 },
    })
    await insertPaychecks(ctx.db, accountId, BIWEEKLY, 210_000)
    for (const date of ['2026-09-10', '2026-10-10', '2026-11-10']) {
      const store = { date, name: 'ACME STORE', amountCents: 50_000 }
      await insertBankTransaction(ctx.db, accountId, store)
    }
  }

  it('has no ways without a plan or a birth year', async () => {
    expect((await call('try_raise', { raiseCents: RAISE })).ways).toBeNull()
    await paidOwner()
    expect((await call('try_raise', { raiseCents: RAISE })).ways).toBeNull()
  })

  it('starts from the plan get_horizon gives, with half lived on unless told', async () => {
    await paidOwner()
    await call('update_settings', { retirement: { birthYear: 1990 } })
    const { ways, uncounted } = await call('try_raise', { raiseCents: RAISE })
    const { later } = await call('get_horizon')
    expect(ways!.map((way) => way.livedCents)).toEqual([0, RAISE, 25_000, 0])
    expect(ways![0]).toMatchObject({
      ...{ id: 'none', debtsGoneIn: 0, atAge: 65 },
      ...{ needCents: later!.couldStop!.needMonthlyCents, workAge: later!.couldStop!.ages.mid },
    })
    expect(uncounted).toBe(later!.couldStop!.uncounted)
  })

  it('takes the part lived on, never more than the raise', async () => {
    await paidOwner()
    await call('update_settings', { retirement: { birthYear: 1990 } })
    const { ways } = await call('try_raise', { raiseCents: RAISE, livedCents: 10_000 })
    expect(ways!.find((way) => way.id === 'some')!.livedCents).toBe(10_000)
    await expect(call('try_raise', { raiseCents: 100, livedCents: 200 })).rejects.toThrow(
      'livedCents cannot be more than the raise',
    )
  })
})
