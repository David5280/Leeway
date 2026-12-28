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
import { debtFreeReserve } from '../savings/debtFreeBy.js'
import type { SteadyBills } from './steadyBills.js'
import { splitPaycheck, type PaycheckSplit, type SplitDebt, type SplitFacts } from './split.js'

export interface SteadyInputs {
  bills: { [Paid in keyof SteadyBills]: Pick<SteadyBills[Paid][number], 'monthlyCents'>[] }
  payCadence: Cadence
  today: IsoDate
}

/** One paycheck alone, with its even share of a month's bills and card minimums. */
export function steadyPaycheck(facts: SplitFacts, inputs: SteadyInputs): PaycheckSplit {
  const share = (monthlyCents: number) => convertCadence(monthlyCents, 'month', inputs.payCadence)
  const shareOf = (bills: { monthlyCents: number }[]) =>
    share(bills.reduce((sum, bill) => sum + bill.monthlyCents, 0))
  const { fromCash, onCards } = inputs.bills
  const debts = facts.debts.map((debt): SplitDebt => ({
    ...debt,
    sentCents: 0,
    minimumDueCents: share(debt.minimumCents),
  }))
  // The months ahead charge the cards' interest themselves, so what everyday money holds for it is free.
  const charged = share(facts.debts.reduce((sum, debt) => sum + debt.interestCents, 0))
  const { essentialsCents: essentials, interestCents: held } = facts.spending
  const essentialsCents = essentials - Math.min(held, charged) + shareOf(onCards)
  return splitPaycheck({
    ...facts,
    debts,
    spending: { ...facts.spending, essentialsCents },
    // Saving for a tracked bill is paying it, and every bill has its even share below.
    setAsides: facts.setAsides.filter((aside) => !aside.forBill),
    // What this paycheck already sent and saved, and cash carried in, come once, and with bills spread evenly no paycheck falls short for another.
    savedCents: 0,
    carriedCents: 0,
    keepAhead: null,
    bills: [{ name: 'Bills', amountCents: shareOf(fromCash), dueDate: null }],
    debtFreeReserveCents: debtFreeReserve({ ...facts, ...inputs, debts }),
  })
}
