// What is owed on each card and loan once a payment made today is in. Every
// payoff date starts from here (horizon/ahead.ts, savings/planOutlook.ts), so
// money about to be sent is never counted as still owed on one screen and as
// gone on another. Pure.

import type { PayoffOrder } from '../savings/planSettings.js'
import type { SplitDebt } from './split.js'
import { payCards } from './splitCards.js'
import { Purse } from './splitLine.js'

/**
 * The debts once a payment made today is in: shared out as the paycheck plan
 * shares it (splitCards.ts). A statement still free of interest that is not
 * paid whole becomes debt carried at the card's rate.
 */
export function debtsAfter(
  debts: SplitDebt[],
  toCardsCents: number,
  payoffOrder: PayoffOrder,
): SplitDebt[] {
  const minimums = new Purse(Math.max(0, toCardsCents))
  const paid = new Map(debts.map((debt) => [debt.accountId, minimums.take(debt.minimumDueCents)]))
  const { extras } = payCards(
    { cardPlan: 'split', cushionSharePercent: 0, payoffOrder, debts },
    minimums,
    0,
  )
  return debts.map((debt) => {
    const extra = extras.get(debt.accountId)
    const paidCents =
      paid.get(debt.accountId)! + (extra?.statementCents ?? 0) + (extra?.extraCents ?? 0)
    const owed = debt.startsCharging ? debt.statementCents : debt.paydownCents
    return {
      ...debt,
      paydownCents: Math.max(0, owed - paidCents),
      statementCents: Math.max(0, debt.statementCents - paidCents),
      startsCharging: false,
    }
  })
}
