// Steady costs worth a quote elsewhere (shopAround.ts), read from stored
// payments through get_shop_around. Every name and amount is made up.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { ShopAround } from '../src/domain/shopAround.js'
import { actionCaller } from './actionCaller.js'
import {
  createTestContext,
  insertBankAccount,
  insertBankTransaction,
  resetData,
} from './helpers.js'

const INSURANCE = 'GENERAL_SERVICES_INSURANCE'
const INTERNET = 'RENT_AND_UTILITIES_INTERNET_AND_CABLE'
/** The 3rd of each month from this December to the November the tests run in. */
const MONTHS = [
  '2025-12',
  ...Array.from({ length: 11 }, (_, i) => `2026-${`${i + 1}`.padStart(2, '0')}`),
]
/** The same payment every month. */
const all = (dollars: number): number[] => MONTHS.map(() => dollars)

describe('get_shop_around', () => {
  let ctx: Awaited<ReturnType<typeof createTestContext>>
  let accountId: string
  const { call } = actionCaller(() => ctx)
  const costs = () => call('get_shop_around') as Promise<ShopAround[]>
  beforeAll(async () => {
    ctx = await createTestContext()
  })
  afterAll(() => ctx.db.end())
  beforeEach(async () => {
    await resetData(ctx.db)
    accountId = (await insertBankAccount(ctx.db, { subtype: 'checking' })).accountId
  })

  /** Payments on the 3rd of each month up to the latest, one for each of these dollars. */
  async function pay(name: string, detailed: string, dollars: number[]) {
    for (const [i, month] of MONTHS.slice(-dollars.length).entries())
      await insertBankTransaction(ctx.db, accountId, {
        ...{ date: `${month}-03`, name, amountCents: dollars[i]! * 100, detailed },
      })
  }

  it('says what each costs now and cost around a year ago, the dearest first', async () => {
    await pay('PINE INTERNET', INTERNET, all(80))
    // The first payment covers part of a month, so it is no price to go by alone.
    await pay('ACME INSURANCE', INSURANCE, [120, ...Array(5).fill(200), ...Array(6).fill(300)])
    const [insurance, internet] = await costs()
    expect(insurance).toMatchObject({
      ...{ name: 'Acme Insurance', kind: 'insurance' },
      ...{ monthlyCents: 30_000, beforeMonthlyCents: 20_000, yearlyCents: 360_000 },
    })
    expect(insurance!.payments).toHaveLength(12)
    expect(insurance!.payments[0]).toEqual({ date: '2025-12-03', amountCents: 12_000 })
    expect(internet).toMatchObject({
      ...{ name: 'Pine Internet', kind: 'internet' },
      ...{ monthlyCents: 8_000, beforeMonthlyCents: 8_000 },
    })
  })

  it('gives the price Bills gives once a bill tracks it', async () => {
    await pay('PINE INTERNET', INTERNET, [...Array(10).fill(70), 120, 110])
    expect(await costs()).toMatchObject([{ monthlyCents: 7_000 }])
    await call('create_bill', {
      ...{ name: 'Internet', matchPattern: 'pine internet', amountCents: 11_500 },
      ...{ cadence: 'month', anchorDate: '2026-12-03' },
    })
    expect(await costs()).toMatchObject([
      { monthlyCents: 11_500, beforeMonthlyCents: 7_000, yearlyCents: 138_000 },
    ])
  })

  it('gives no price from a year ago before one was seen', async () => {
    await pay('ACME INSURANCE', INSURANCE, [100, 100, 100, 100])
    expect(await costs()).toMatchObject([{ beforeMonthlyCents: null, yearlyCents: 120_000 }])
  })

  it('leaves out what nobody else sells, what is too small and what comes back', async () => {
    await pay('ELM RENT', 'RENT_AND_UTILITIES_RENT', all(900))
    await pay('TINY PHONE', 'RENT_AND_UTILITIES_TELEPHONE', all(10))
    await pay('ACME INSURANCE', INSURANCE, all(-100))
    expect(await costs()).toEqual([])
  })
})
