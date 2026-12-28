// What an investment account holds, as get_investments gives it. Every name
// and amount is made up.

import type { Output } from '../api/client'

export type Investments = Output<'get_investments'>['accounts'][number]
type Holding = Investments['holdings'][number]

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

export function investmentsOf(accountId: string, fields: Partial<Investments> = {}): Investments {
  return {
    accountId,
    holdings: [
      holding('vti', { name: 'Total Market Index', valueCents: 300_000, gainCents: 50_000 }),
      holding('bnd', { name: 'Bond Fund', valueCents: 100_000, gainCents: -5_000 }),
    ],
    valueCents: 400_000,
    balanceCents: 400_000,
    gain: { gainCents: 45_000, costBasisCents: 355_000, percent: 12.7, unknownCost: 0 },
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
