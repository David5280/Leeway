// The weeks ahead (get_forecast) cut at each payday, the one place that is
// done: Home's Paycheck by paycheck (widgets/paychecks.ts) and Bills and
// ahead's Which paycheck pays what (pages/plan/paycheckWindows.ts) both group
// what is due by these windows, so the two never split it differently. Pure.

import type { Forecast, ForecastItem } from '../api/client'
import { addDays, type IsoDate } from './dates'

export type Payday = Extract<ForecastItem, { type: 'payday' }>

/** The days one paycheck covers: from its payday to the day before the next. */
export interface PaydayWindow {
  /** The payday that opens it; null for the days before the first one. */
  payday: Payday | null
  start: IsoDate
  end: IsoDate
  /** False for the last payday's: the weeks run out before the next payday, so more may be due. */
  whole: boolean
}

/** The paydays in the weeks ahead, soonest first. */
export const paydaysIn = (forecast: Pick<Forecast, 'weeks'>): Payday[] =>
  forecast.weeks.flatMap((week) => week.items.filter((item) => item.type === 'payday'))

/** The day something counts on: anything overdue is still to pay, so it counts today. */
export const countsOn = (date: IsoDate, today: IsoDate): IsoDate => (date < today ? today : date)

/**
 * The weeks ahead cut at each payday: the days before the first one (none
 * when payday is today), then each paycheck's. Nothing without a payday.
 */
export function paydayWindows(forecast: Pick<Forecast, 'today' | 'weeks'>): PaydayWindow[] {
  const paydays = paydaysIn(forecast)
  const [first] = paydays
  if (!first) return []
  const before: PaydayWindow = {
    payday: null,
    start: forecast.today,
    end: addDays(first.date, -1),
    whole: true,
  }
  const windows = paydays.map((payday, index): PaydayWindow => {
    const next = paydays[index + 1]
    // A payday comes from a week, so there is always a last one.
    const end = next ? addDays(next.date, -1) : forecast.weeks.at(-1)!.end
    return { payday, start: payday.date, end, whole: next !== undefined }
  })
  return first.date > forecast.today ? [before, ...windows] : windows
}
