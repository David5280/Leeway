// The next weeks as stretches of money: today until payday, then each paycheck
// until the next. Each one shows what comes in, what has to go out of it, what
// everyday spending usually takes and what that leaves spare. The tightest is
// the one to plan around. Pure, so the app redraws it as the owner decides.
//
// A card's payment depends on that decision: once a card is cleared, there is
// no minimum on it to find later. So each payment keeps its card, and
// sparesAfter leaves out the ones on cards paid off.

import { addDays, addMonths, type IsoDate } from '../../lib/dates.js'
import type { BillDue } from '../cashFlow.js'

/** The stretches run at least this many days ahead, on to the next payday. */
export const LEAST_DAYS_AHEAD = 35

/** How far they run with no payday in sight. */
export const DAYS_AHEAD_WITHOUT_PAY = 42

/** A payday always falls within this many days of the least, however often pay comes. */
const LONGEST_PAY_GAP_DAYS = 35

/** Something that has to leave checking on a day. */
export interface DueItem {
  name: string
  date: IsoDate
  amountCents: number
  /** The bill it is; null for a payment to a card or loan. */
  billId: string | null
  /** The card or loan it pays; null for a bill. */
  accountId: string | null
  /** True for a payment not billed yet, taken to be like the last one. */
  estimated: boolean
}

export interface Stretch {
  /** Today, or the payday it starts on. */
  from: IsoDate
  /** The day before the next payday, or the last day looked at. */
  to: IsoDate
  /** Whether it starts with a paycheck; false for the one already running. */
  paid: boolean
  /** The cash it starts from: what is in checking today, or the paycheck. */
  startCents: number
  /** Due in it, soonest first. */
  due: DueItem[]
  /** What everyday spending takes in it: essentials, fun money and set-asides together. */
  everydayCents: number
}

export interface StretchFacts {
  today: IsoDate
  /** The paydays ahead, soonest first. */
  paydays: IsoDate[]
  paycheckCents: number
  /** In checking now, less what an overdraft needs. */
  cashCents: number
  due: DueItem[]
  /** Everyday spending still planned until the next payday. */
  everydayLeftCents: number
  /** Everyday spending planned from each paycheck. */
  everydayPerPaycheckCents: number
}

/** The last day to read paydays to, so stretchesEnd finds one. */
export const paydaysNeededTo = (today: IsoDate, leastDays = LEAST_DAYS_AHEAD): IsoDate =>
  addDays(today, leastDays + LONGEST_PAY_GAP_DAYS)

/**
 * The day the stretches stop, itself left out: a payday, so the last paycheck
 * is seen whole and its spare money is not guessed from part of it.
 */
export function stretchesEnd(
  today: IsoDate,
  paydays: IsoDate[],
  leastDays = LEAST_DAYS_AHEAD,
): IsoDate {
  const least = addDays(today, leastDays)
  return paydays.find((day) => day >= least) ?? addDays(today, DAYS_AHEAD_WITHOUT_PAY)
}

/** Months a payment is looked for again, enough to pass the last day in any case. */
const REPEAT_MONTHS = [1, 2, 3]

/**
 * The bills and payments due before `end`, with each card's or loan's next
 * payments added a month apart: the bank has billed only the first.
 */
export function dueAhead(bills: BillDue[], end: IsoDate): DueItem[] {
  return bills
    .flatMap((bill): DueItem[] => {
      const { billId, name, dueDate, amountCents, accountId = null, onPlansCents = 0 } = bill
      const first = { billId, name, date: dueDate, amountCents, accountId, estimated: false }
      // A bill's later dates are in the list already, as a payment plan's are; a card payment's are not.
      if (accountId === null) return [first]
      const later = REPEAT_MONTHS.map((months) => ({
        ...first,
        amountCents: amountCents - onPlansCents,
        date: addMonths(dueDate, months),
        estimated: true,
      }))
      return [first, ...later]
    })
    .filter((item) => item.date < end)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
}

/** The stretches from today until `end` (stretchesEnd), each up to the day before the next payday. */
export function stretchesAhead(
  facts: StretchFacts,
  end = stretchesEnd(facts.today, facts.paydays),
): Stretch[] {
  const starts = [facts.today, ...facts.paydays.filter((day) => day > facts.today && day < end)]
  return starts.map((from, index) => {
    const until = starts[index + 1] ?? end
    const running = index === 0
    return {
      from,
      to: addDays(until, -1),
      paid: !running,
      startCents: running ? facts.cashCents : facts.paycheckCents,
      // Anything late is due out of the money there is now.
      due: facts.due.filter((item) => (running || item.date >= from) && item.date < until),
      everydayCents: running ? facts.everydayLeftCents : facts.everydayPerPaycheckCents,
    }
  })
}

/** What each stretch leaves spare, below zero when it falls short, once these cards are paid off. */
export function sparesAfter(stretches: Stretch[], paidOffIds: ReadonlySet<string>): number[] {
  return stretches.map((stretch) =>
    stretch.due
      .filter((item) => item.accountId === null || !paidOffIds.has(item.accountId))
      .reduce((left, item) => left - item.amountCents, stretch.startCents - stretch.everydayCents),
  )
}

/** The paycheck with the least to spare; null with no paycheck in sight. */
export function tightestPaycheck(stretches: Stretch[], spares: number[]): number | null {
  const paid = stretches.flatMap((stretch, index) => (stretch.paid ? [index] : []))
  if (paid.length === 0) return null
  return paid.reduce((least, index) => (spares[index]! < spares[least]! ? index : least))
}
