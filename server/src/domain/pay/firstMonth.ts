// How many months the first one ahead holds (payoff.ts FirstMonth): the next
// calendar month, and as much of a month as the paychecks still to come in
// this one bring. Every date a plan gives counts from here, so it holds still
// between paydays and when the month turns. Pure.

import { addDays, addMonths, type IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import type { FirstMonth } from '../payoff.js'
import type { PaydaysThrough } from './payYear.js'

/** Any amount shows what part of a month a paycheck is; a big one rounds the least. */
const MONTH_CENTS = 100_000_000

/** A payday today is left out: what it brings is planned today. */
export function firstMonthFrom(
  today: IsoDate,
  cadence: Cadence,
  paydaysThrough: PaydaysThrough,
): FirstMonth {
  const lastOfMonth = addDays(addMonths(today, 1, 1), -1)
  const aPaycheck = convertCadence(MONTH_CENTS, 'month', cadence) / MONTH_CENTS
  return 1 + paydaysThrough(lastOfMonth).length * aPaycheck
}
