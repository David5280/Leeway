// A purchase spread over equal monthly parts at 0%, as many stores offer: what
// it asks for each month, and what that does to the date the debt is gone,
// beside the plan without it. The server and the web app both work it out
// here. Pure.

import { besidePlans, planToCome } from '../paymentPlans/ahead.js'
import { CARDS, lookAhead } from './ahead.js'
import type { MonthsAhead } from './changedMonth.js'

export interface PaidOverTime {
  /** What it asks for each month, the last one a little less when it does not divide evenly. */
  monthlyCents: number
  months: number
  /** Months until the debt is gone, without it and with it: 0 with no debt, null when that is over 50 years. */
  debtGoneIn: { without: number | null; with: number | null }
  /** Interest the debt charges on top, for having less paid to it each month. */
  addedInterestCents: number
}

/** The purchase beside the plan, its first payment next month. */
export function payOverTime(
  { facts, choice }: Pick<MonthsAhead, 'facts' | 'choice'>,
  amountCents: number,
  months: number,
): PaidOverTime {
  const purchase = planToCome({ name: 'Purchase', amountCents, months })
  const without = lookAhead(facts, choice)
  const beside = lookAhead(besidePlans(facts, purchase), choice)
  return {
    monthlyCents: purchase.monthlyCents,
    months,
    debtGoneIn: { without: without.doneIn[CARDS]!, with: beside.doneIn[CARDS]! },
    addedInterestCents: beside.interestCents - without.interestCents,
  }
}
