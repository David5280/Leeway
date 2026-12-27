// How the owner's dates have moved: what Leeway expected some weeks ago
// (get_forecast_history) beside what it expects now (get_horizon). A plan is
// only ever compared with a plan, and a usual pace with a usual pace. Pure.

import {
  forecastOf,
  type Forecast,
  type ForecastDay,
} from '../../../server/src/domain/horizon/forecast'
import { daysBetween } from '../../../server/src/lib/dates'
import type { Horizon } from './outcome'

export type { ForecastDay }

/** How far back is compared with, once there is that much; until then the oldest, from a week on. */
const DAYS_BACK = 28
const LEAST_DAYS_BACK = 7

/** The forecast to compare today's with; null until one is a week old. */
export function lookBack(weeks: ForecastDay[], today: string): ForecastDay | null {
  const old = weeks.filter(({ day }) => daysBetween(day, today) >= LEAST_DAYS_BACK)
  return old.findLast(({ day }) => daysBetween(day, today) >= DAYS_BACK) ?? old[0] ?? null
}

/** Every week kept and today, oldest first; today's is always the live one. */
export function pathOf(weeks: ForecastDay[], horizon: Horizon): ForecastDay[] {
  const now = forecastOf(horizon)
  const past = weeks.filter(({ day }) => day < horizon.today)
  return now ? [...past, { day: horizon.today, ...now }] : past
}

const monthNumber = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))

/** Months from one done date to another, above 0 for later. */
export const monthsLater = (was: string, now: string): number => monthNumber(now) - monthNumber(was)

/** The plan's months, or the usual pace's. */
export type Pace = 'plan' | 'usual'

/** Months later an entry in the list is done than it was expected to be; null when it cannot be told. */
export function movedBy(was: Forecast, now: Forecast, pace: Pace, id: string): number | null {
  const [before, after] = [was[pace]?.[id], now[pace]?.[id]]
  return before && after ? monthsLater(before, after) : null
}
