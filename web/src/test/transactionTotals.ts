// What a search comes to (get_transaction_totals), for tests.

import type { Totals } from '../horizon/activity/monthTotals'

/** Twelve months of the same $40, $55 in October and $20 so far in November. */
export function totalsOf(fields: Partial<Totals> = {}): Totals {
  const months = Array.from({ length: 12 }, (_, i) => ({
    start: new Date(Date.UTC(2025, 11 + i, 1)).toISOString().slice(0, 10),
    current: i === 11,
    spentCents: 4_000,
    incomeCents: 0,
    count: 6,
  }))
  months[10]!.spentCents = 5_500
  months[11]!.spentCents = 2_000
  return {
    total: { spentCents: 2_000, incomeCents: 0, count: 3 },
    biggest: { id: 't1', displayName: 'Bean House', date: '2026-11-08', amountCents: 650 },
    months,
    averageMonth: { spentCents: 4_100, incomeCents: 0 },
    ...fields,
  }
}
