// The cash in checking from today to payday, as it drops with each bill: the
// one path behind the Plan's line, its lowest point and the below zero
// warning (belowZero.ts), so none of them can disagree. Pure. Day to day
// spending and the money plan's hold are left out, as they are for the
// shortfall: the line shows what the bills leave. It starts at what checking
// holds now, less what an overdrawn account owes; a bill already overdue, or
// due today, is a step down on today.

import { addDays, type IsoDate } from '../lib/dates.js'
import type { CashFlow } from './cashFlow.js'

export interface CashPoint {
  date: IsoDate
  cents: number
  /** The bills that come out this day, by name; empty on a day with none. */
  bills: string[]
}

type Flow = Pick<CashFlow, 'today' | 'nextPayday' | 'cashCents' | 'overdraftCents' | 'billsDue'>

/** The bills due each day to payday, an overdue one on today, soonest day first. */
function billsByDay(flow: Flow): [IsoDate, { cents: number; names: string[] }][] {
  const byDay = new Map<IsoDate, { cents: number; names: string[] }>()
  for (const bill of flow.billsDue) {
    const day = bill.dueDate < flow.today ? flow.today : bill.dueDate
    if (day > flow.nextPayday) continue
    const known = byDay.get(day) ?? { cents: 0, names: [] }
    byDay.set(day, { cents: known.cents + bill.amountCents, names: [...known.names, bill.name] })
  }
  return [...byDay].sort(([a], [b]) => a.localeCompare(b))
}

/** Cash after the bills due by each day: steps down on each due date, flat between, to payday. */
export function cashPath(flow: Flow): CashPoint[] {
  let cents = flow.cashCents - flow.overdraftCents
  const points: CashPoint[] = [{ date: flow.today, cents, bills: [] }]
  for (const [day, due] of billsByDay(flow)) {
    // A point the day before keeps the line flat until the bill comes out.
    const before = addDays(day, -1)
    if (before > points.at(-1)!.date) points.push({ date: before, cents, bills: [] })
    cents -= due.cents
    points.push({ date: day, cents, bills: due.names })
  }
  if (points.at(-1)!.date < flow.nextPayday)
    points.push({ date: flow.nextPayday, cents, bills: [] })
  return points
}

/** The lowest the cash gets before payday, and the first day it gets there. */
export function lowestPoint(points: CashPoint[]): CashPoint {
  return points.reduce((low, point) => (point.cents < low.cents ? point : low), points[0]!)
}
