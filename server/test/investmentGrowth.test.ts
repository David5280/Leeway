// What an account has grown by since money first went in (investments/growth.ts),
// told apart from deposits. Every name and amount is made up.

import { describe, expect, it } from 'vitest'
import { growthOf } from '../src/domain/investments/growth.js'
import type { Holding, InvestmentActivity } from '../src/domain/investments/summary.js'

const FUND = { name: 'Acme Index Fund', ticker: 'ACME' }
const CASH = { name: 'Acme Money Market Fund', ticker: 'CASH' }

const held = (fields: Partial<Holding> = {}): Holding => ({
  ...{ ...FUND, securityId: 'fund', securityType: 'mutual fund', quantity: 100 },
  ...{ valueCents: 5_300_000, costBasisCents: 5_000_000, gainCents: 300_000, ...fields },
})
const inCash = (valueCents: number): Holding =>
  held({
    ...{ ...CASH, securityId: 'cash', securityType: 'cash', quantity: valueCents / 100 },
    ...{ valueCents, costBasisCents: null, gainCents: null },
  })

const trade = (
  kind: InvestmentActivity['kind'],
  amountCents: number,
  quantity: number | null,
  fields: Partial<InvestmentActivity> = {},
): InvestmentActivity => ({
  ...{ kind, amountCents, quantity, date: '2026-10-20', name: kind, feesCents: 0 },
  ...{ securityName: FUND.name, ticker: FUND.ticker, ...fields },
})
const cash = { securityName: CASH.name, ticker: CASH.ticker }

/** $50,000 rolled over, all of it in one fund, and a dividend from it put back in. */
const ROLLOVER = [
  trade('contribution', -5_000_000, null, { date: '2026-10-15', securityName: null, ticker: null }),
  trade('buy', 5_000_000, 5_000_000 / 100, { ...cash, date: '2026-10-15' }),
  trade('sell', -5_000_000, -5_000_000 / 100, cash),
  trade('buy', 5_000_000, 99),
  trade('dividend', -60_000, 0, { date: '2026-12-10' }),
  trade('buy', 60_000, 1, { date: '2026-12-10' }),
]

describe('growthOf', () => {
  it('counts a dividend put back in as growth, and the deposit never', () => {
    expect(growthOf(5_300_000, [held()], ROLLOVER)).toEqual({
      ...{ since: '2026-10-15', deposits: [], knownFrom: '2026-10-15', putInCents: 5_000_000 },
      ...{ growthCents: 300_000, percent: 6 },
      ...{ incomeCents: 60_000, byHolding: { fund: 300_000 } },
    })
  })

  it('comes to the same however the bank lists the deposit, or when it doesn’t', () => {
    const [, ...unseen] = ROLLOVER
    // Left out, the money fund it waited in still says which day it came.
    expect(growthOf(5_300_000, [held()], unseen)).toMatchObject({
      ...{ since: '2026-10-15', deposits: [], knownFrom: '2026-10-15' },
    })
    // Without that, it could have come any day up to when it was spent.
    expect(growthOf(5_300_000, [held()], unseen.slice(2))!.knownFrom).toBe('2026-10-20')
    const moved = trade('transfer', -5_000_000, null, { securityName: null, ticker: null })
    for (const trades of [unseen, [moved, ...unseen]]) {
      expect(growthOf(5_300_000, [held()], trades)).toMatchObject({
        ...{ putInCents: 5_000_000, growthCents: 300_000 },
      })
    }
  })

  it('counts what cash earned, held as cash or spent on a fund', () => {
    const earned = trade('interest', -9_000, 0, { ...cash, date: '2026-11-30' })
    const growth = growthOf(5_309_000, [held(), inCash(9_000)], [...ROLLOVER, earned])
    expect(growth).toMatchObject({
      putInCents: 5_000_000,
      growthCents: 309_000,
      incomeCents: 69_000,
    })
    // Every holding's own and what cash earned come to the whole.
    expect(growth!.byHolding).toEqual({ fund: 300_000 })
  })

  it('lists what was put in or taken out after the first day, for the growth on each', () => {
    const later = [
      trade('withdrawal', 50_000, -1, { date: '2026-11-20' }),
      trade('contribution', -100_000, 1, { date: '2026-11-01' }),
    ]
    expect(growthOf(5_350_000, [held()], [...later, ...ROLLOVER])).toMatchObject({
      ...{ knownFrom: '2026-10-15', putInCents: 5_050_000, growthCents: 300_000 },
      deposits: [
        { date: '2026-11-01', cents: 100_000 },
        { date: '2026-11-20', cents: -50_000 },
      ],
    })
  })

  it('takes a fee off it, and never what is put in or taken out later', () => {
    const later = [
      trade('contribution', -100_000, 2),
      trade('withdrawal', 50_000, -1),
      trade('fee', 2_000, null, { securityName: null, ticker: null }),
    ]
    const growth = growthOf(
      5_350_000,
      [held({ quantity: 101, valueCents: 5_350_000 })],
      [...ROLLOVER, ...later],
    )
    // $50,000, and $1,000 more, less $500 out, and the $20 the fee had to be paid with.
    expect(growth).toMatchObject({ putInCents: 5_052_000, growthCents: 298_000 })
  })

  it('keeps what a holding made once it is sold', () => {
    const sold = [
      trade('buy', 100_000, 10, { securityName: 'Pine Corp', ticker: null }),
      trade('sell', -130_000, -10, { securityName: 'Pine Corp', ticker: null }),
      trade('buy', 130_000, 100),
    ]
    expect(growthOf(140_000, [held({ valueCents: 140_000 })], sold)).toMatchObject({
      ...{ putInCents: 100_000, growthCents: 40_000, percent: 40, byHolding: { fund: 10_000 } },
    })
  })

  it('gives none while the trades don’t say how every share came', () => {
    // Only the dividend and what it bought, so most of the shares came before.
    expect(growthOf(5_300_000, [held()], ROLLOVER.slice(4))).toBeNull()
    expect(growthOf(5_300_000, [held()], [])).toBeNull()
    // Shares moved in from elsewhere come with no price.
    const shares = trade('transfer', 0, 100)
    expect(growthOf(5_300_000, [held()], [shares])).toBeNull()
    // Shares sold that were never seen bought.
    const older = trade('sell', -10_000, -3, { securityName: 'Pine Corp', ticker: 'PINE' })
    expect(growthOf(5_300_000, [held()], [...ROLLOVER, older])).toBeNull()
  })

  it('gives no percent once more came out than went in', () => {
    const out = [trade('buy', 100_000, 200), trade('withdrawal', 150_000, -100)]
    expect(growthOf(5_300_000, [held()], out)).toMatchObject({ putInCents: -50_000, percent: null })
  })

  it('knows a holding the bank gives no ticker or name', () => {
    const plain = { ticker: null, name: 'Oak Bond' }
    const bought = trade('buy', 90_000, 100, { ticker: null, securityName: 'Oak Bond' })
    expect(growthOf(100_000, [held({ ...plain, valueCents: 100_000 })], [bought])).toMatchObject({
      ...{ growthCents: 10_000, byHolding: { fund: 10_000 } },
    })
  })
})
