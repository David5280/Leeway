// What an investment account holds, as get_investments gives it. Every name
// and amount is made up.

import type { AccountHistory } from '../../../server/src/domain/accountHistory'
import type { Growth } from '../../../server/src/domain/investments/growth'
import type { Held, Holding } from '../lib/investmentGrowth'

export function holding(id: string, fields: Partial<Holding> = {}): Holding {
  return {
    securityId: id,
    name: `Fund ${id}`,
    ticker: id.toUpperCase(),
    securityType: 'etf',
    quantity: 1,
    valueCents: 10_000,
    costBasisCents: 8_000,
    gainCents: 2_000,
    ...fields,
  }
}

export function investmentsOf(accountId: string, fields: Partial<Held> = {}): Held {
  return {
    accountId,
    holdings: [
      holding('vti', { name: 'Total Market Index', valueCents: 300_000, gainCents: 50_000 }),
      holding('bnd', { name: 'Bond Fund', valueCents: 100_000, gainCents: -5_000 }),
    ],
    valueCents: 400_000,
    balanceCents: 400_000,
    gain: { gainCents: 45_000, costBasisCents: 355_000, percent: 12.7, unknownCost: 0 },
    growth: null,
    year: { incomeCents: 4_500, addedCents: 40_000, feesCents: 400 },
    recent: [
      {
        date: '2026-11-01',
        kind: 'dividend',
        name: 'Dividend',
        securityName: 'Total Market Index',
        ticker: 'VTI',
        quantity: null,
        amountCents: -1_250,
        feesCents: null,
      },
    ],
    ...fields,
  }
}

/** $3,600 put in on Sep 1, and $400 made since. */
export const GROWTH: Growth = {
  ...{ since: '2026-09-01', knownFrom: '2026-09-01', deposits: [] },
  ...{ putInCents: 360_000, growthCents: 40_000, percent: 11.1, incomeCents: 4_500 },
  byHolding: { vti: 45_000, bnd: -5_000 },
}

/** Its balance on some of the days since. */
export const GROWN: AccountHistory = {
  ...{ accountId: 'big', estimatedBefore: null },
  points: [
    { date: '2026-09-20', balanceCents: 355_000 },
    { date: '2026-10-20', balanceCents: 380_000 },
    { date: '2026-11-17', balanceCents: 400_000 },
  ],
}
