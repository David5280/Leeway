// Finding charges and deposits that repeat on a schedule in a list of
// transactions: subscriptions, bills and paychecks (recurring.ts reads the
// transactions and what the owner tracks or dismissed). Pure.

import { daysBetween, type IsoDate } from '../lib/dates.js'
import { median } from '../lib/money.js'
import { convertCadence, type Cadence } from '../lib/periods.js'
import { bankCodeOf } from './bankCode.js'
import { CADENCE_BANDS, type CadenceBand } from './cadenceBands.js'
import { merchantKey } from './merchantKey.js'
import type { AccountMasks } from './safeName.js'
import { merchantDisplayName } from './transactionName.js'
import { nextUsual } from './usualDay.js'

/** One past transaction, as detection needs it. Amounts are positive for money out. */
export interface PastTransaction {
  date: IsoDate
  merchantName: string | null
  name: string
  amountCents: number
  categoryId: string | null
  /** The account it came out of or went into. */
  accountId?: string
  /** The bank's own category codes (Plaid's), when it gave them. */
  providerCategoryPrimary?: string | null
  providerCategoryDetailed?: string | null
}

export interface RecurringSeries {
  /** Stable key for the merchant, used to dismiss a suggestion and to match it again. */
  key: string
  /** The merchant name as it appeared most recently. */
  name: string
  direction: 'out' | 'in'
  cadence: Cadence
  /**
   * What it costs now, always positive: the median, or the latest steady
   * amount once the price changed and held (currentAmount).
   */
  typicalAmountCents: number
  /** False when every charge was within a few percent of the typical amount. */
  amountVaries: boolean
  count: number
  lastDate: IsoDate
  /** When the next one is expected: on its usual day (usualDay.ts). */
  nextDate: IsoDate
  /** The category most of them were filed under, if any. */
  categoryId: string | null
  /** The account most of the latest few came out of or went into: where it is paid from now. */
  accountId: string | null
  /** What the bank's category says it is, else a fixed monthly or yearly charge reads as a subscription (kindOfSeries). */
  suggestedKind: 'bill' | 'subscription'
  /** Set when the name could be anyone's: what a model is shown instead (modelLabels.ts). */
  modelLabel?: string
}

/** The ones that cost money: paychecks repeat too, and shape the payday, not the bills. */
export const chargesIn = (found: RecurringSeries[]): RecurringSeries[] =>
  found.filter(({ direction }) => direction === 'out')

/** What they come to a month, whatever each one's cadence. */
export const monthlyCostOf = (found: RecurringSeries[]): number =>
  found.reduce(
    (sum, series) => sum + convertCadence(series.typicalAmountCents, series.cadence, 'month'),
    0,
  )

/** Share of gaps that must fit the cadence. One skipped or doubled month is tolerated. */
const REGULAR_SHARE = 0.75
/** Amounts within this share of the median count as the same price. */
const FIXED_AMOUNT_TOLERANCE = 0.05
/** Charges in a row at one new price that show the price changed and held. */
const NEW_PRICE_COUNT = 3
/** The latest charges, which say which account it is paid from now. */
const RECENT_COUNT = 3

/** Whether two amounts are the same price, give or take the tolerance. */
const samePrice = (amount: number, price: number) =>
  Math.abs(amount - price) <= price * FIXED_AMOUNT_TOLERANCE

/**
 * What a series costs now, from its amounts (oldest first). Usually the
 * median of them all. But when the latest few settled at a new price (a car
 * loan refinanced from $653 to $426 a month), the median across the change
 * is a price never charged, so the new price stands alone once it has held
 * for NEW_PRICE_COUNT charges in a row. A single odd charge changes nothing.
 */
export function currentAmount(amounts: number[]): number {
  const newest = amounts.at(-1)!
  // Walk back from the newest charge while the price stays the same.
  let start = amounts.length - 1
  while (start > 0 && samePrice(amounts[start - 1]!, newest)) start -= 1
  const held = amounts.length - start
  const changed = start > 0 && held >= NEW_PRICE_COUNT
  return median(changed ? amounts.slice(start) : amounts)
}

/**
 * The cadence whose band most gaps fall in, if enough of them do. The bands
 * do not overlap, so at most one can hold the regular share of the gaps.
 */
function cadenceOfGaps(gaps: number[]): CadenceBand | null {
  for (const band of CADENCE_BANDS) {
    const fitting = gaps.filter((gap) => gap >= band.min && gap <= band.max).length
    if (gaps.length + 1 >= band.minCount && fitting / gaps.length >= REGULAR_SHARE) return band
  }
  return null
}

function mostCommon(values: (string | null)[]): string | null {
  const counts = new Map<string, number>()
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1)
  let best: string | null = null
  for (const [value, count] of counts) if (!best || count > counts.get(best)!) best = value
  return best
}

/** Bank categories that are a bill whatever the amount: loans (buy now, pay later too), rent, utilities, insurance. */
const BILL_CODES = /^(LOAN_PAYMENTS|RENT_AND_UTILITIES|GENERAL_SERVICES_INSURANCE)/

/** Bank categories that are a subscription even when tax nudges the amount: streaming video and music. */
const SUBSCRIPTION_CODES = /^(ENTERTAINMENT_TV_AND_MOVIES|ENTERTAINMENT_MUSIC_AND_AUDIO)/

/** The bank's category most of a series' charges carry, finest first; '' with none. */
export function seriesCodeOf(charges: PastTransaction[]): string {
  return mostCommon(charges.map((charge) => bankCodeOf(charge) || null)) ?? ''
}

/**
 * Whether the bank itself files a series' charges as a bill: a loan, rent, a
 * utility or insurance. Never a card payment, which the card's own statement
 * holds (cardPayments in bills).
 */
export function billByBankCode(charges: PastTransaction[]): boolean {
  const code = seriesCodeOf(charges)
  return BILL_CODES.test(code) && !code.startsWith('LOAN_PAYMENTS_CREDIT_CARD')
}

/**
 * Bill or subscription. The bank's usual category for the charges decides
 * when it is sure; otherwise a steady monthly or yearly charge reads as a
 * subscription and anything else as a bill.
 */
function kindOfSeries(
  charges: PastTransaction[],
  cadence: Cadence,
  amountVaries: boolean,
): RecurringSeries['suggestedKind'] {
  const code = seriesCodeOf(charges)
  if (BILL_CODES.test(code)) return 'bill'
  if (SUBSCRIPTION_CODES.test(code)) return 'subscription'
  return !amountVaries && (cadence === 'month' || cadence === 'year') ? 'subscription' : 'bill'
}

/**
 * Whether a series is still running on `today`: its next charge is not more
 * than its cadence's grace days overdue. The one test of a series being
 * active, so everything built on found series (suggestions, subscriptions,
 * the check-in) drops a cancelled charge at the same time.
 */
export function stillRunning(nextDate: IsoDate, today: IsoDate, band: CadenceBand): boolean {
  return daysBetween(nextDate, today) <= band.graceDays
}

/** Reads one merchant's charges (same direction, oldest first) as a series, if they repeat. */
function seriesOf(
  key: string,
  direction: 'out' | 'in',
  charges: PastTransaction[],
  today: IsoDate,
  masks: AccountMasks,
): RecurringSeries | null {
  // Two charges on the same day (a split payment) count as one occurrence.
  const days = [...new Set(charges.map((c) => c.date))]
  const gaps = days.slice(1).map((day, i) => daysBetween(days[i]!, day))
  const band = gaps.length > 0 ? cadenceOfGaps(gaps) : null
  if (!band) return null

  const last = charges.at(-1)!
  const nextDate = nextUsual(days, band.cadence)
  if (!stillRunning(nextDate, today, band)) return null

  const amounts = charges.map((c) => Math.abs(c.amountCents))
  const typical = currentAmount(amounts)
  // Measured across every charge, so a series whose price changed reads as a bill.
  const amountVaries = amounts.some((a) => !samePrice(a, typical))
  return {
    key,
    name: merchantDisplayName(last, { masks }),
    direction,
    cadence: band.cadence,
    typicalAmountCents: typical,
    amountVaries,
    count: days.length,
    lastDate: last.date,
    nextDate,
    categoryId: mostCommon(charges.map((c) => c.categoryId)),
    // A bill moved to another account follows its latest payments, not its history.
    accountId: mostCommon(charges.slice(-RECENT_COUNT).map((c) => c.accountId ?? null)),
    // Money coming in is never a subscription.
    suggestedKind: direction === 'out' ? kindOfSeries(charges, band.cadence, amountVaries) : 'bill',
  }
}

/** A series found, with its transactions, oldest first, and the newest of them. */
export interface Found<T extends PastTransaction> {
  series: RecurringSeries
  charges: T[]
  last: T
}

/**
 * Groups transactions by merchant and direction, and keeps the groups whose
 * dates repeat on a regular cadence and are still going. Sorted with the
 * soonest expected first. Names show none of the account masks given.
 */
export function detectRecurring(
  transactions: PastTransaction[],
  today: IsoDate,
  masks: AccountMasks,
): RecurringSeries[] {
  return findSeries(transactions, today, masks).map(({ series }) => series)
}

/** detectRecurring, keeping each series' transactions, oldest first, and its newest beside it. */
export function findSeries<T extends PastTransaction>(
  transactions: T[],
  today: IsoDate,
  masks: AccountMasks,
): Found<T>[] {
  const groups = new Map<string, T[]>()
  for (const tx of transactions) {
    const key = merchantKey(tx)
    if (!key || tx.amountCents === 0) continue
    const direction = tx.amountCents > 0 ? 'out' : 'in'
    const group = `${direction}:${key}`
    const charges = groups.get(group)
    if (charges) charges.push(tx)
    else groups.set(group, [tx])
  }
  const found: Found<T>[] = []
  for (const [group, charges] of groups) {
    const [direction, key] = group.split(/:(.*)/s) as ['out' | 'in', string]
    charges.sort((a, b) => a.date.localeCompare(b.date))
    const series = seriesOf(key, direction, charges, today, masks)
    if (series) found.push({ series, charges, last: charges.at(-1)! })
  }
  return found.sort(
    (a, b) =>
      a.series.nextDate.localeCompare(b.series.nextDate) ||
      a.series.key.localeCompare(b.series.key),
  )
}
