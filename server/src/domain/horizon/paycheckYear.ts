// The next year of paychecks: what each one's bills take, what everyday
// spending does, and what that leaves free for cards, goals or something fun.
// Monthly bills and yearly ones land unevenly, so some paychecks have room and
// some have none; seeing them a year ahead is how to time anything big.
// An estimate: pay, bills and budgets as they are now. Card payments are left
// out, since what is free is what pays the cards.

import type { Db } from '../../db/pool.js'
import type { IsoDate } from '../../lib/dates.js'
import type { Cadence } from '../../lib/periods.js'
import { readPayPeriod } from '../playbook/payPeriod.js'
import { readPlanBasis } from '../savings/moneyPlan.js'
import type { Settings } from '../settings.js'
import { coverShort, type Kept } from './coverShort.js'
import { NOTHING_NOW, readStretches } from './readStretches.js'
import type { Stretch } from './stretches.js'

const DAYS_A_YEAR = 365

/** Paychecks a whole month usually brings, for the cadences where some months bring one more. */
const USUAL_A_MONTH: Partial<Record<Cadence, number>> = { week: 4, biweek: 2 }

export interface YearPaycheck {
  payday: IsoDate
  /** The day before the next payday. */
  to: IsoDate
  bills: { name: string; date: IsoDate; amountCents: number }[]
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
  /** The whole months that bring one paycheck more than usual, as "2027-04". */
  extraMonths: string[]
}

/** The whole months ahead with a paycheck more than usual. Pure. */
export function extraMonths(paydays: IsoDate[], cadence: Cadence): string[] {
  const usual = USUAL_A_MONTH[cadence]
  if (usual === undefined) return []
  const months = paydays.map((day) => day.slice(0, 7))
  // The first and last months may have paydays this list does not reach.
  const whole = [...new Set(months)].slice(1, -1)
  return whole.filter((month) => months.filter((one) => one === month).length > usual)
}

/** Each paycheck with what it pays and leaves, today's own stretch left out. Pure. */
export function yearOf(stretches: Stretch[], cadence: Cadence): PaycheckYear {
  const ahead = stretches.filter((stretch) => stretch.paid)
  const paychecks = ahead.map(({ from, to, due, startCents, everydayCents }): YearPaycheck => {
    const bills = due
      .filter((item) => item.accountId === null)
      .map(({ name, date, amountCents }) => ({ name, date, amountCents }))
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
    extraMonths: extraMonths(
      paychecks.map((one) => one.payday),
      cadence,
    ),
  }
}

/** The year as of today; null without a pay schedule, a usual paycheck or enough to plan from. */
export async function readPaycheckYear(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<PaycheckYear | null> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const period = await readPayPeriod(db, settings, today)
  const basis = await readPlanBasis(db, settings, today, now)
  if (!period || !basis) return null
  const { steady } = basis
  const stretches = await readStretches(db, settings, today, steady, NOTHING_NOW, DAYS_A_YEAR)
  return yearOf(stretches, period.cadence)
}
