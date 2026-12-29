// The last tax refund and what filing early for one like it is worth: when it
// could land, what it does to the debt, and which money in counts as one.
// Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { recategorize } from '../src/domain/categorize.js'
import { CARDS, lookAhead, type AheadFacts } from '../src/domain/horizon/ahead.js'
import { refundEarly } from '../src/domain/horizon/refundEarly.js'
import { readNextRefund, refundAhead } from '../src/domain/tax/lastRefund.js'
import { actionCaller } from './actionCaller.js'
import { CARD } from './fixtures/split.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const LAST = { refundCents: 150_000, cameOn: '2026-04-20' }

describe('refundAhead', () => {
  it('lands about three weeks after the W-2s are in, beside the day the last one came', () => {
    const ahead = { ...LAST, usualOn: '2027-04-20', soonOn: '2027-02-22' }
    expect(refundAhead(LAST, '2026-12-01')).toEqual(ahead)
    expect(refundAhead(LAST, '2027-01-31')).toEqual(ahead)
    // Later than that, three weeks from today.
    expect(refundAhead(LAST, '2027-03-10')?.soonOn).toBe('2027-03-31')
  })

  it('is over once filing now would land no sooner, and not on before December', () => {
    expect(refundAhead(LAST, '2027-03-30')).toBeNull()
    expect(refundAhead({ ...LAST, cameOn: '2026-02-20' }, '2026-12-01')).toBeNull()
    expect(refundAhead(LAST, '2026-11-30')).toBeNull()
  })
})

const facts: AheadFacts = {
  debts: [{ ...CARD, paydownCents: 420_000, statementCents: 420_000 }],
  ...{ payoffOrder: 'rate', minimumsOnly: false, monthlyCents: 40_000 },
  ...{ costs: [], endings: [], goals: [] },
}
const choice = { order: [CARDS], toCardsCents: 0, toGoalsCents: 0 }
const REFUND = { ...LAST, usualOn: '2027-04-20', soonOn: '2027-02-22', mayBeTaxed: null }
const early = (changes: Partial<AheadFacts> = {}, refund = REFUND) =>
  refundEarly({ facts: { ...facts, ...changes }, choice }, refund, '2026-12-15')

describe('refundEarly', () => {
  it('saves the interest of the months it lands sooner, and says how much sooner the debt ends', () => {
    const found = early()!
    expect(found).toMatchObject(REFUND)
    expect(found.savesCents).toBe(found.lateInterestCents - found.soonInterestCents)
    // Two months of interest at 24.99% on $1,500, and a little on that interest.
    expect(found.savesCents).toBeGreaterThan(6_200)
    expect(found.savesCents).toBeLessThan(7_500)
    expect(found.months).toBe(lookAhead(facts, choice).doneIn[CARDS])
    expect(found.months - found.monthsWith).toBe(4)
  })

  it('saves nothing in the same month, and is nothing with no debt or no end to it', () => {
    expect(early({}, { ...REFUND, usualOn: '2027-02-27' })!.savesCents).toBe(0)
    expect(early({ debts: [] })).toBeNull()
    expect(early({ monthlyCents: 0, minimumsOnly: true, debts: [CARD] })?.savesCents ?? 0).toBe(0)
  })

  it('counts a refund beside a yearly cost that comes the same month', () => {
    const costs = [{ name: 'Fee', amountCents: 30_000, inMonths: 2 }]
    const months = early({ costs })!
    expect(months.monthsWith).toBeGreaterThanOrEqual(early()!.monthsWith)
    expect(months.savesCents).toBeGreaterThan(0)
  })
})

describe('readNextRefund', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  let accountId: string
  const { call } = actionCaller(() => ctx)

  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    ;({ accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' }))
  })

  const refund = (date: string, amountCents: number, name = 'IRS TREAS 310 TAX REF') =>
    insertBankTransaction(ctx.db, accountId, {
      ...{ date, name, amountCents: -amountCents },
      ...{ primary: 'INCOME', detailed: 'INCOME_TAX_REFUND' },
    })
  const readOn = (today: string) => readNextRefund(ctx.db, today)

  it('takes the biggest refund of the last season', async () => {
    expect(await readOn('2026-12-15')).toBeNull()
    await refund('2025-03-01', 300_000)
    await refund('2026-04-02', 40_000, 'STATE TAX REFUND')
    await refund('2026-04-20', 150_000)
    await insertBankTransaction(ctx.db, accountId, {
      ...{ date: '2026-04-10', name: 'ACME PAYROLL', amountCents: -210_000 },
      ...{ primary: 'INCOME', detailed: 'INCOME_WAGES' },
    })
    expect(await readOn('2026-12-15')).toEqual(REFUND)
    // Before the next season is near, there is nothing to do about it.
    expect(await readOn('2026-10-15')).toBeNull()
  })

  it('names the largest sum from outside that year, which may be taxed', async () => {
    await refund('2026-04-20', 150_000)
    await call('create_category', {
      ...{ name: 'Moves', kind: 'transfer', providerCategories: ['TRANSFER_IN'] },
    })
    const moneyIn = (date: string, amountCents: number) =>
      insertBankTransaction(ctx.db, accountId, {
        ...{ date, name: 'DEPOSIT', amountCents: -amountCents },
        ...{ primary: 'TRANSFER_IN', detailed: 'TRANSFER_IN_OTHER_TRANSFER_IN' },
      })
    await moneyIn('2026-03-03', 499_900)
    await recategorize(ctx.db)
    expect((await readOn('2026-12-15'))?.mayBeTaxed).toBeNull()
    await moneyIn('2026-05-06', 800_000)
    await recategorize(ctx.db)
    expect((await readOn('2026-12-15'))?.mayBeTaxed).toEqual({
      ...{ amountCents: 800_000, cameOn: '2026-05-06' },
    })
  })

  it('is an alert through February, once it is time to file, until one comes', async () => {
    const id = await refund('2026-04-20', 150_000)
    const alertsOn = async (day: string) => {
      ctx.setNow(new Date(`${day}T18:00:00Z`))
      return (await call('list_alerts', {})).filter((alert) => alert.kind === 'time_to_file')
    }
    expect(await alertsOn('2027-01-31')).toEqual([])
    expect(await alertsOn('2027-02-01')).toMatchObject([
      {
        ...{ severity: 'info', accountId, amountCents: 150_000, date: '2027-02-22' },
        message:
          'Your W-2s should be in, so you can file your taxes. Your last refund, $1,500, came Apr 20. File online now and one could land around Feb 22. It may be more or less this time.',
        summary: 'You can file your taxes now. Your last refund, $1,500, came Apr 20.',
        charge: { id, merchant: null },
      },
    ])
    expect(await alertsOn('2027-03-04')).toEqual([])
    await refund('2027-02-18', 90_000)
    expect(await alertsOn('2027-02-19')).toEqual([])
  })

  it('is over once this season’s has come, and leaves a small one alone', async () => {
    await refund('2026-04-20', 150_000)
    await refund('2027-02-18', 90_000)
    expect(await readOn('2027-02-17')).not.toBeNull()
    expect(await readOn('2027-02-18')).toBeNull()
    await resetData(ctx.db)
    ;({ accountId } = await insertBankAccount(ctx.db, { subtype: 'checking' }))
    await refund('2026-04-20', 19_900)
    expect(await readOn('2026-12-15')).toBeNull()
  })
})
