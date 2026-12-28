// A cost worth shopping around for, as get_shop_around answers it: half as
// much again as a year ago, unless a test says otherwise.

import type { ShopCost } from '../lib/shopping'

export const insurance = (fields: Partial<ShopCost> = {}): ShopCost => ({
  ...{ key: 'acme', name: 'Acme Insurance', kind: 'insurance' },
  ...{ monthlyCents: 30_000, beforeMonthlyCents: 20_000, yearlyCents: 360_000 },
  payments: [
    { date: '2025-12-03', amountCents: 15_000 },
    { date: '2026-01-03', amountCents: 30_000 },
  ],
  ...fields,
})
