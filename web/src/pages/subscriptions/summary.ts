// What subscriptions add up to: each one's cost a month and a year, biggest
// first, with a color of its own so the strip of shares tells them apart, and
// which were last charged more than tracked (a price that went up). Pure.

import type { Bill } from '../../api/client'
import type { MonthlyTotals } from '../../lib/flows'
import { CATEGORY_COLORS } from '../../lib/theme'

/** One subscription, priced a month and a year whatever its cadence. */
export interface Subscription {
  bill: Bill
  monthlyCents: number
  yearlyCents: number
  /** Its part of all subscriptions' cost, 0 to 1. */
  part: number
  color: string
  /** What its last charge was over the tracked amount, when it was over; else null. */
  raisedCents: number | null
}

export interface Subscriptions {
  list: Subscription[]
  monthlyCents: number
  yearlyCents: number
}

/** Bills tracked as subscriptions, biggest monthly cost first, with their totals. */
export function summarize(bills: Bill[]): Subscriptions {
  const tracked = bills
    .filter((bill) => bill.kind === 'subscription')
    .sort((a, b) => b.monthlyCents - a.monthlyCents || a.name.localeCompare(b.name))
  const monthlyCents = tracked.reduce((sum, bill) => sum + bill.monthlyCents, 0)
  const list = tracked.map((bill, index) => ({
    bill,
    monthlyCents: bill.monthlyCents,
    yearlyCents: bill.monthlyCents * 12,
    part: monthlyCents > 0 ? bill.monthlyCents / monthlyCents : 0,
    // The palette in turn, so neighbours in the strip never share a color.
    color: CATEGORY_COLORS[index % CATEGORY_COLORS.length]![1],
    raisedCents: raisedBy(bill),
  }))
  return { list, monthlyCents, yearlyCents: monthlyCents * 12 }
}

/** How much more the last charge was than the tracked amount, or null if it was not more. */
function raisedBy(bill: Bill): number | null {
  if (bill.lastPaidCents === null || bill.lastPaidCents <= bill.amountCents) return null
  return bill.lastPaidCents - bill.amountCents
}

/**
 * Subscriptions against a month's spending, in one sentence, when there is a
 * month to compare with: "That's 12% of what you spend in a typical month."
 */
export function shareOfSpending(monthlyCents: number, spentMonthlyCents: number): string | null {
  if (monthlyCents === 0 || spentMonthlyCents <= 0) return null
  const percent = Math.max(1, Math.round((monthlyCents / spentMonthlyCents) * 100))
  return `That's ${percent}% of what you spend in a typical month.`
}

/** The months a typical one is taken from: the last few whole ones, not the one running. */
const TYPICAL_MONTHS = 3

/**
 * A typical month's spending: the middle of the last few whole months the
 * bank history fully covers, or null with none yet.
 */
export function typicalMonthCents(totals: MonthlyTotals): number | null {
  const first = totals.firstTransactionDate
  const whole = totals.months
    .filter((month) => !month.current && (first === null || month.start >= first))
    .slice(-TYPICAL_MONTHS)
    .map((month) => month.spentCents)
    .sort((a, b) => a - b)
  if (whole.length === 0) return null
  const middle = Math.floor(whole.length / 2)
  return whole.length % 2 ? whole[middle]! : Math.round((whole[middle - 1]! + whole[middle]!) / 2)
}
