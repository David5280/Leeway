// What a bill that moves with the season, like water, comes to over a year,
// worked out from its own payments, so a dear summer or a cheap winter never
// stands for every month ahead. Its amount still says what the next one is
// likely to be (varyingBills.ts); an average the owner gives stands before
// this one.
//
// It reads the very payments that leave everyday spending for a bill
// (paidToBills.ts), all of them, so each dollar counts once: in the bill's
// average, or in everyday spending.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { convertCadence, type Cadence } from '../lib/periods.js'
import { amountsVary } from './billChanges.js'
import { CYCLE_DAYS, cyclesOf, type DatedCharge } from './billCycles.js'
import { matchedBills, matchedPayments } from './paidToBills.js'

const YEAR_DAYS = 365

/** How far short of a year two payments a year apart may fall, since due dates wander. */
const WANDER_DAYS = 15

/** More payments than this a cycle are shopping that shares the bill's name, not the bill. */
const MOST_A_CYCLE = 2

/** Far enough back to hold a year of a quarterly bill, with a cycle to spare at each end. */
const LOOKBACK_DAYS = YEAR_DAYS + 2 * CYCLE_DAYS.quarter + WANDER_DAYS

/**
 * What a bill comes to each time it falls due, on average over the year up to
 * its latest payment. Null when the amount holds steady between price changes,
 * when no payment goes back a year, or when too many of them share its name.
 * A yearly bill has no season to average. `charges` come newest first.
 */
export function yearAverageCents(charges: DatedCharge[], cadence: Cadence): number | null {
  if (cadence === 'year') return null
  const cycles = cyclesOf(charges, CYCLE_DAYS[cadence])
  if (!amountsVary(cycles.map((cycle) => cycle.amountCents))) return null
  const yearBefore = addDays(cycles[0]!.date, WANDER_DAYS - YEAR_DAYS)
  const startedAt = cycles.findIndex((cycle) => cycle.date <= yearBefore)
  if (startedAt === -1) return null
  // What was paid after the starting cycle fills the days from it to the latest.
  const start = cycles[startedAt]!.date
  const paid = charges.filter((charge) => charge.date > start)
  if (paid.length > startedAt * MOST_A_CYCLE) return null
  const paidCents = paid.reduce((sum, charge) => sum + charge.amountCents, 0)
  const days = daysBetween(start, cycles[0]!.date)
  return convertCadence((paidCents * YEAR_DAYS) / days, 'year', cadence)
}

/** Keeps each bill's average over its last year up to date with its payments. */
export async function learnYearAverages(db: Db, today: IsoDate): Promise<void> {
  const bills = await matchedBills(db)
  if (bills.length === 0) return
  const range = { start: addDays(today, -LOOKBACK_DAYS), end: addDays(today, 1) }
  const newestFirst = (await matchedPayments(db, [range], false)).reverse()
  for (const bill of bills) {
    const charges = newestFirst.filter((payment) => payment.billId === bill.id)
    const averageCents = yearAverageCents(charges, bill.cadence)
    if (averageCents === bill.learnedAverageCents) continue
    await db.query('UPDATE bills SET learned_average_cents = $2 WHERE id = $1', [
      bill.id,
      averageCents,
    ])
  }
}
