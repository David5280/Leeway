// The steady paycheck: what one paycheck pays for in an ordinary month, with
// every bill spread evenly over the paychecks that pay it. Pure.
//
// One pay period's own split (split.ts) holds only the bills due in it, so two
// paychecks a fortnight apart can leave very different amounts free. Counting
// months ahead from either would move the debt free date every payday. This
// one leaves the same whichever paycheck it is read in, so the months ahead,
// and every date and total they give, rest on it.

import type { IsoDate } from '../../lib/dates.js'
import { convertCadence, type Cadence } from '../../lib/periods.js'
import type { Bill } from '../bills.js'
import { debtFreeReserve } from '../savings/debtFreeBy.js'
import { splitPaycheck, type PaycheckSplit, type SplitDebt, type SplitFacts } from './split.js'

export interface SteadyInputs {
  /** Every tracked bill paid from cash (cardBills.ts), due this pay period or not. */
  bills: Pick<Bill, 'monthlyCents'>[]
  payCadence: Cadence
  today: IsoDate
}

/** One paycheck alone, with its even share of a month's bills and card minimums. */
export function steadyPaycheck(facts: SplitFacts, inputs: SteadyInputs): PaycheckSplit {
  const share = (monthlyCents: number) => convertCadence(monthlyCents, 'month', inputs.payCadence)
  const monthlyCents = inputs.bills.reduce((sum, bill) => sum + bill.monthlyCents, 0)
  const debts = facts.debts.map((debt): SplitDebt => ({
    ...debt,
    minimumDueCents: share(debt.minimumCents),
  }))
  return splitPaycheck({
    ...facts,
    debts,
    // Cash carried in comes once, and with bills spread evenly no paycheck falls short for another.
    carriedCents: 0,
    keepAhead: null,
    bills: [{ name: 'Bills', amountCents: share(monthlyCents), dueDate: null }],
    debtFreeReserveCents: debtFreeReserve({ ...facts, ...inputs, debts }),
  })
}
