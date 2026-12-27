// The monthly charge a bank makes for having an account, and when the next one
// is likely. Banks file it under "other" fees, so only its words tell it from
// the rest. Pure.

import { addDays, addMonths, type IsoDate } from '../lib/dates.js'

/** Plaid's code for the fees it has no better name for. */
export const OTHER_FEES = 'BANK_FEES_OTHER_BANK_FEES'
const MONTHLY_WORDS = /\bmonthly\b.*\b(?:service|maintenance|account)\b/i

export const isMonthlyFee = ({ name, code }: { name: string; code: string | null }): boolean =>
  code === OTHER_FEES && MONTHLY_WORDS.test(name)

/** One charged, or given back when below 0. */
export interface MonthlyFeeLine {
  accountId: string
  date: IsoDate
  name: string
  amountCents: number
  code: string | null
}

/** The next one an account is likely to be charged. */
export interface NextFee {
  cents: number
  /** A month after the last. */
  date: IsoDate
}

/** Banks post it a few days either side of the month. */
const LATE_DAYS = 5

/** The next one on each account, from lines oldest first; none where the last was given back or has not come again. */
export function nextMonthlyFees(
  lines: MonthlyFeeLine[],
  today: IsoDate,
): ReadonlyMap<string, NextFee> {
  const last = new Map(lines.filter(isMonthlyFee).map((line) => [line.accountId, line]))
  const next = [...last].map(([accountId, { amountCents, date }]) => {
    return [accountId, { cents: amountCents, date: addMonths(date, 1) }] as const
  })
  return new Map(
    next.filter(([, { cents, date }]) => cents > 0 && date >= addDays(today, -LATE_DAYS)),
  )
}
