// Money in against money out, month by month: the shape the income and
// spending chart, its card and its drill-down read. Pure, so the math is
// tested on its own. A month the bank history starts partway through is left
// off altogether: it holds only part of its money, so it would read as a
// month of little in and out. Money in is filed income plus unfiled deposits,
// so the bars show every dollar that arrived. The usual month is the server's
// one figure (a typical month's pay less usual spending), never worked out
// again here, so this card and every other screen agree to the cent.

import type { Output } from '../api/client'

export type MonthlyTotals = Output<'get_monthly_totals'>
export type MonthTotals = MonthlyTotals['months'][number]

export interface FlowMonth {
  start: string
  /** Money in: filed income plus unfiled deposits. */
  incomeCents: number
  spentCents: number
  /** What was left after spending: income less spending, negative when more went out. */
  keptCents: number
  current: boolean
}

/** A typical month's pay, usual spending and what they leave, from the server. */
export type UsualMonth = NonNullable<MonthlyTotals['usual']>

export interface Flows {
  months: FlowMonth[]
  /** The usual month, or null before there is pay and enough spending to go on. */
  usual: UsualMonth | null
}

/** Each month's money in, out and kept, beside the usual month. */
export function flowsFrom({ firstTransactionDate, months: totals, usual }: MonthlyTotals): Flows {
  // Empty months before the bank history starts are left off the chart, not drawn as zeros,
  // and so is a month it starts partway through.
  const inOf = (month: MonthTotals) => month.incomeCents + month.unfiledInCents
  const first = totals.findIndex(
    (month) =>
      month.current ||
      (month.start >= (firstTransactionDate ?? '') &&
        (inOf(month) !== 0 || month.spentCents !== 0)),
  )
  const months = totals.slice(Math.max(0, first)).map((month) => ({
    start: month.start,
    incomeCents: inOf(month),
    spentCents: month.spentCents,
    keptCents: inOf(month) - month.spentCents,
    current: month.current,
  }))
  return { months, usual }
}

/**
 * Whether a month's spending bar reads as a problem: a finished month where
 * more went out than came in. The running month is not judged yet.
 */
export function overspent(month: FlowMonth): boolean {
  return !month.current && month.keptCents < 0
}

/** The card's answer in a few words: what a usual month keeps, or how far it runs short. */
export function flowsHeadline(flows: Flows): { cents: number; words: string } | null {
  if (!flows.usual) return null
  const { keptCents } = flows.usual
  if (keptCents < 0) return { cents: -keptCents, words: 'more out than in, a usual month' }
  return { cents: keptCents, words: 'kept in a usual month' }
}
