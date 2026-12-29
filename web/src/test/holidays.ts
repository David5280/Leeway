// What the holidays cost over usual, as get_unusual_spending answers it, and
// the saving Plan suggests from it.

import type { UnusualSpending } from '../../../server/src/domain/unusualSpending'
import { suggestion } from './funds'

export const HOLIDAYS: NonNullable<UnusualSpending['holidays']> = {
  start: '2026-11-20',
  through: '2026-12-25',
  over: true,
  spentCents: 139_600,
  usualCents: 43_200,
  extraCents: 96_400,
  categories: [
    { categoryId: 'gifts', name: 'Gifts', spentCents: 80_000, usualCents: 0, extraCents: 80_000 },
    {
      categoryId: 'food',
      name: 'Food',
      spentCents: 60_000,
      usualCents: 40_000,
      extraCents: 20_000,
    },
  ],
}

/** The saving Plan suggests for them, at a share that is easy to spot. */
export const SAVING = {
  ...suggestion({ name: 'Holidays', amountCents: 96_400, dueDate: '2027-11-20' }),
  ...{ key: 'holidays', basis: 'holidays' as const, perPeriodCents: 4_100 },
}
