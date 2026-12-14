// A debt free date the owner sets (savingsPlan.debtFreeBy): the least the
// cards must get each month to be paid off by then, and that as each
// paycheck's share beyond the minimums already due. The paycheck split holds
// that much for the cards before fun money (playbook/split.ts), so the date
// changes what each card is paid. Pure: the money plan and the split's facts
// read the debts and pass them in.

import { dateParts, type IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import { planPayoff, startingMinimums, type Debt } from '../payoff.js'
import type { SplitDebt } from '../playbook/split.js'
import { payoffDebts } from './planOutlook.js'
import type { PayoffOrder } from './planSettings.js'

/**
 * Whole months from today's month to the target's, as a payoff counts them:
 * a plan of that many months finishes in the target's month (payoff.ts
 * payoffMonth). Zero or less once the target month has come.
 */
export function monthsUntil(today: IsoDate, by: IsoDate): number {
  const from = dateParts(today)
  const to = dateParts(by)
  return (to.year - from.year) * 12 + (to.month - from.month)
}

/**
 * The least paid to the cards a month, minimums included, that pays every
 * one off within `months`: found by halving, since paying more never takes
 * longer. Paying every balance at once always gets there.
 */
export function monthlyToClear(debts: Debt[], months: number, order: PayoffOrder): number {
  const strategy = order === 'rate' ? 'avalanche' : 'snowball'
  const clears = (extra: number) => {
    const plan = planPayoff(debts, extra, strategy)
    return plan.months !== null && plan.months <= months
  }
  let low = 0
  let high = debts.reduce((sum, debt) => sum + debt.balanceCents, 0)
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (clears(mid)) high = mid
    else low = mid + 1
  }
  return startingMinimums(debts) + low
}

export interface DebtFreeFacts {
  debts: SplitDebt[]
  debtFreeBy: IsoDate | null
  payoffOrder: PayoffOrder
  payCadence: Cadence
  today: IsoDate
}

/**
 * What each paycheck holds for the cards beyond the minimums due before
 * payday, so they are paid off by the owner's date. Nothing without a date,
 * with no card worth paying down early, or once the date's month has come.
 * The minimums plan pays only minimums by choice, so the split leaves it unused there.
 */
export function debtFreeReserve(facts: DebtFreeFacts): number {
  if (facts.debtFreeBy === null) return 0
  const debts = payoffDebts(facts.debts)
  const months = monthsUntil(facts.today, facts.debtFreeBy)
  if (debts.length === 0 || months < 1) return 0
  const monthly = monthlyToClear(debts, months, facts.payoffOrder)
  const perPaycheck = convertCadence(monthly, 'month', facts.payCadence)
  const dueNow = facts.debts.reduce((sum, debt) => sum + debt.minimumDueCents, 0)
  return Math.max(0, perPaycheck - dueNow)
}
