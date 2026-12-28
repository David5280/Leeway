// Why spending changed, as get_spending_drivers answers it: eight ordinary
// weeks beside the eight before them.

import type { SpendingDriver, SpendingDrivers } from '../../../server/src/domain/spendingDrivers'

/** Out more often, and paying more each time. */
export const EATING_OUT_UP: SpendingDriver = {
  ...{ categoryId: 'eating-out', name: 'Eating out', changeCents: 12_000 },
  ...{ oftenCents: 9_000, priceCents: 3_000 },
  ...{ now: { count: 17, eachCents: 2_400 }, before: { count: 11, eachCents: 2_100 } },
}
/** Fewer trips, each one dearer: its two parts pull apart. */
export const GROCERIES_DOWN: SpendingDriver = {
  ...{ categoryId: 'groceries', name: 'Groceries', changeCents: -4_000 },
  ...{ oftenCents: -6_000, priceCents: 2_000 },
  ...{ now: { count: 11, eachCents: 6_010 }, before: { count: 11, eachCents: 5_990 } },
}

export const driversOf = (
  changeCents: number,
  drivers: SpendingDriver[],
): { change: SpendingDrivers } => ({
  change: { days: 56, since: { now: '2026-09-22', before: '2026-07-28' }, changeCents, drivers },
})
