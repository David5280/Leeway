// A debt free date the owner sets (savingsPlan.debtFreeBy): the least the
// cards must get each month to be paid off by then, and that as each
// paycheck's share beyond the minimums already due. The paycheck split holds
// that much for the cards before fun money (playbook/split.ts), so the date
// changes what each card is paid. Pure: the money plan and the split's facts
// read the debts and pass them in.

import { dateParts, type IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import { planPayoff, startingMinimums, strategyFor, type Debt } from '../payoff.js'
import type { SplitDebt } from '../playbook/split.js'
import { beyondMinimums } from '../retirement/freeMoney.js'
import { payoffDebts } from './planOutlook.js'
import type { MonthShape } from './monthShape.js'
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
 * The least set aside for the cards a month, minimums included, that pays
 * every one off within `months` and the yearly costs that come before then:
 * found by halving, since paying more never takes longer. Paying every
 * balance and cost at once always gets there.
 */
export function monthlyToClear(
  debts: Debt[],
  months: number,
  order: PayoffOrder,
  { costs, firstMonth }: MonthShape,
): number {
  const minimums = startingMinimums(debts)
  const clears = (extra: number) => {
    const free = { monthlyCents: minimums + extra, endings: [], costs, firstMonth }
    const extraIn = beyondMinimums(free, minimums)
    const plan = planPayoff(debts, extraIn, strategyFor(order), firstMonth)
    return plan.months !== null && plan.months <= months
  }
  let low = 0
  let high =
    debts.reduce((sum, debt) => sum + debt.balanceCents, 0) +
    costs.reduce((sum, cost) => sum + cost.amountCents, 0)
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (clears(mid)) high = mid
    else low = mid + 1
  }
  return minimums + low
}

export interface DebtFreeFacts {
  debts: SplitDebt[]
  debtFreeBy: IsoDate | null
  payoffOrder: PayoffOrder
  payCadence: Cadence
  /** What sets the months until then apart: the first one, and the yearly costs to pay as they come. */
  monthShape: MonthShape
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
  const monthly = monthlyToClear(debts, months, facts.payoffOrder, facts.monthShape)
  // To the next dollar: a cent short each paycheck can take a month more.
  const perPaycheck = Math.ceil(convertCadence(monthly, 'month', facts.payCadence) / 100) * 100
  const dueNow = facts.debts.reduce((sum, debt) => sum + debt.minimumDueCents, 0)
  return Math.max(0, perPaycheck - dueNow)
}
