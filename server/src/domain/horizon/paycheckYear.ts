// The next year of paychecks: what each one's bills take, what everyday
// spending does, and what that leaves free for cards, goals or something fun.
// Monthly bills and yearly ones land unevenly, so some paychecks have room and
// some have none; seeing them a year ahead is how to time anything big.
// An estimate: pay, bills and budgets as they are now. Card payments are left
// out, since what is free is what pays the cards.

import type { Db } from '../../db/pool.js'
import { addDays, daysBetween, maxDate, type IsoDate } from '../../lib/dates.js'
import { fullerMonths } from '../pay/payYear.js'
import { getFinancialProfile } from '../profile/profile.js'
import { readPlanBasis } from '../savings/moneyPlan.js'
import type { Settings } from '../settings.js'
import { findFundSuggestions } from '../sinkingFunds/suggest.js'
import { seasonAt } from '../usualSpending.js'
import { coverShort, type Kept } from './coverShort.js'
import { NOTHING_NOW, readStretches } from './readStretches.js'
import type { Stretch } from './stretches.js'

const DAYS_A_YEAR = 365

export interface YearBill {
  name: string
  date: IsoDate
  amountCents: number
  /** Set for a cost that came about a year ago, which no bill tracks and nothing saves for yet. */
  expected?: true
  /** What a model is shown in place of a name that could be anyone's (modelLabels.ts). */
  modelLabel?: string
}

/** A cost expected again: due on its date, or spent evenly from then through `through`. */
export interface ExpectedCost extends YearBill {
  through?: IsoDate
}

export interface YearPaycheck {
  payday: IsoDate
  /** The day before the next payday. */
  to: IsoDate
  /** What is due from it, soonest first. */
  bills: YearBill[]
  billsCents: number
  /** What bills and everyday spending leave; below zero when they need more than it brings. */
  freeCents: number
}

export interface PaycheckYear {
  /** A usual paycheck, and what everyday spending and set-asides take of each. */
  paycheckCents: number
  everydayCents: number
  paychecks: YearPaycheck[]
  /** What all of them leave free together. */
  freeCents: number
  /** What the ones with room keep for the ones without (coverShort.ts). */
  kept: Kept[]
  /** The whole months that bring one paycheck more than usual, each by its first day (pay/payYear.ts). */
  extraMonths: IsoDate[]
}

/** The part of an expected cost that falls from `from` through `to`; null when none does. */
function partIn(
  { from, to }: Pick<Stretch, 'from' | 'to'>,
  { through, ...cost }: ExpectedCost,
): YearBill | null {
  const last = through ?? cost.date
  if (last < from || to < cost.date) return null
  const days = daysBetween(cost.date, last) + 1
  // What is spent before a day, rounded once, so the parts add up to the whole.
  const spentBefore = (day: IsoDate) => {
    const gone = Math.min(days, Math.max(0, daysBetween(cost.date, day)))
    return Math.round((cost.amountCents * gone) / days)
  }
  const amountCents = spentBefore(addDays(to, 1)) - spentBefore(from)
  return { ...cost, date: maxDate(from, cost.date), amountCents }
}

/** The bills due in a stretch, and what falls in it of the expected costs. */
function billsIn({ from, to, due }: Stretch, expected: ExpectedCost[]): YearBill[] {
  const tracked = due
    .filter((item) => item.accountId === null)
    .map(({ name, date, amountCents }) => ({ name, date, amountCents }))
  const falling = expected
    .map((cost) => partIn({ from, to }, cost))
    .filter((part): part is YearBill => part !== null)
  return [...tracked, ...falling].sort((a, b) => a.date.localeCompare(b.date))
}

/** Each paycheck with what it pays and leaves, today's own stretch left out. Pure. */
export function yearOf(
  stretches: Stretch[],
  extraMonths: IsoDate[],
  expected: ExpectedCost[] = [],
): PaycheckYear {
  const ahead = stretches.filter((stretch) => stretch.paid)
  const paychecks = ahead.map((stretch): YearPaycheck => {
    const { from, to, startCents, everydayCents } = stretch
    const bills = billsIn(stretch, expected)
    const billsCents = bills.reduce((sum, bill) => sum + bill.amountCents, 0)
    const freeCents = startCents - everydayCents - billsCents
    return { payday: from, to, bills, billsCents, freeCents }
  })
  const free = paychecks.map((one) => one.freeCents)
  return {
    paycheckCents: ahead[0]?.startCents ?? 0,
    everydayCents: ahead[0]?.everydayCents ?? 0,
    paychecks,
    freeCents: free.reduce((sum, cents) => sum + cents, 0),
    kept: coverShort(ahead, free, 0).kept,
    extraMonths,
  }
}

/** The yearly costs found with no bill and no savings for them; a tracked bill is due on its own. */
async function readExpected(db: Db, settings: Settings, today: IsoDate): Promise<ExpectedCost[]> {
  const found = await findFundSuggestions(db, settings, today)
  return found
    .filter((one) => one.billId === null)
    .map(({ name, dueDate, amountCents, basis, modelLabel }) => ({
      ...{ name, date: dueDate, amountCents, expected: true },
      // Holiday shopping is spread over the season, not one bill on its first day.
      ...(basis === 'holidays' && { through: addDays(seasonAt(dueDate)!.end, -1) }),
      ...(modelLabel && { modelLabel }),
    }))
}

/** The year as of today; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readPaycheckYear(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<PaycheckYear | null> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const basis = await readPlanBasis(db, settings, today, now)
  if (!basis) return null
  const { steady } = basis
  const stretches = await readStretches(db, settings, today, steady, NOTHING_NOW, DAYS_A_YEAR)
  const { pay } = await getFinancialProfile(db, settings, today)
  const fuller = pay.year ? fullerMonths(pay.year) : []
  return yearOf(
    stretches,
    fuller.map(({ month }) => month),
    await readExpected(db, settings, today),
  )
}
