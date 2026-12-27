// An example of spending lately for tests: four two week paychecks, the last
// one running, with a few made-up purchases, and the usual a day worked out
// by the server's own rule, so what a test sees always adds up.

import {
  spentIn,
  usualADay,
  type SpendingDay,
  type SpendingLately,
  type SpendingStretch,
} from '../../../server/src/domain/spendingDays'
import { addDays } from '../lib/dates'

export const FOOD = 'food'
export const EATING_OUT = 'eating-out'
export const CLOTHES = 'clothes'

/** What was bought: the day of the stretch (0 is its first), where, and how much. */
type Bought = readonly [day: number, categoryId: string | null, cents: number]

/** The days of a stretch so far, with what was bought on them. */
export const daysWith = (start: string, count: number, bought: readonly Bought[]): SpendingDay[] =>
  Array.from({ length: count }, (_, day) => ({
    date: addDays(start, day),
    spent: bought
      .filter(([on]) => on === day)
      .map(([, categoryId, cents]) => ({ categoryId, cents })),
  }))

/** $60 of food every other day and $40 out each Friday: $500 over two weeks. */
const USUAL: readonly Bought[] = [
  ...[0, 2, 4, 6, 8, 10, 12].map((day): Bought => [day, FOOD, 6_000]),
  [0, EATING_OUT, 4_000],
  [7, EATING_OUT, 4_000],
]

/** A two week paycheck held to $600. */
export function paycheck(
  start: string,
  bought: readonly Bought[],
  changes: Partial<SpendingStretch> = {},
  count = 14,
): SpendingStretch {
  const days = daysWith(start, count, bought)
  return {
    start,
    end: addDays(start, 13),
    limitCents: 60_000,
    spentCents: [...spentIn(days).values()].reduce((sum, cents) => sum + cents, 0),
    projectedCents: null,
    days,
    ...changes,
  }
}

/** Five days into the fourth paycheck, with twice the usual spent eating out. */
export function exampleLately(changes: Partial<SpendingLately> = {}): SpendingLately {
  const stretches = [
    paycheck('2026-07-10', USUAL),
    paycheck('2026-07-24', [...USUAL, [9, CLOTHES, 18_000]]),
    paycheck('2026-08-07', USUAL, { limitCents: null }),
    paycheck(
      '2026-08-21',
      [
        [0, FOOD, 6_000],
        [2, FOOD, 6_000],
        [2, EATING_OUT, 9_000],
        [3, null, 1_500],
      ],
      { projectedCents: 65_000 },
      5,
    ),
  ]
  const past = stretches.slice(0, -1).flatMap((one) => one.days)
  const usual = usualADay(past, '2026-08-21', [])!
  const usualOf = (id: string | null) => {
    const usualCents = Math.round((usual.get(id) ?? 0) * 14)
    return { usualCents, usualSmallCents: usualCents }
  }
  return {
    today: '2026-08-25',
    by: 'plan',
    categories: [
      { categoryId: FOOD, name: 'Groceries', job: 'everyday', ...usualOf(FOOD) },
      {
        categoryId: EATING_OUT,
        name: 'Eating out',
        job: 'fun',
        ...usualOf(EATING_OUT),
      },
      { categoryId: CLOTHES, name: 'Clothes', job: 'fun', ...usualOf(CLOTHES) },
      { categoryId: null, name: 'Not sorted yet', job: 'unsorted', ...usualOf(null) },
    ],
    stretches,
    ...changes,
  }
}
