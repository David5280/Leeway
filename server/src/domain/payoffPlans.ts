// Avalanche, snowball and minimums-only plans for the owner's debts. Each
// debt is planned from what it carried from the latest statement, the same
// way the money plan's outlook takes it (payoff.ts carriedDebt), so a payoff
// date is the same on every screen. With a money plan they start, as it does,
// from what is owed once today's payment is sent. Planning only: nothing here pays.

import type { Db } from '../db/pool.js'
import type { IsoDate } from '../lib/dates.js'
import { listDebts, type DebtPlans } from './debts.js'
import {
  carriedDebt,
  payoffMonth,
  planPayoff,
  startingMinimums,
  strategyFor,
  type Extra,
  type FirstMonth,
} from './payoff.js'
import type { SplitDebt } from './playbook/split.js'
import { splitDebts } from './playbook/splitDebts.js'
import type { PayoffOrder } from './savings/planSettings.js'

/**
 * Avalanche, snowball and minimums-only plans, paying `extra` a month over
 * the minimums, the same or by month, with the one the owner's payoff order picks.
 */
export async function debtPlans(
  db: Db,
  extra: Extra,
  today: IsoDate,
  order: PayoffOrder,
  /** What is owed once the money plan's payment today is in; all of it without one. */
  debtsLeft?: SplitDebt[],
  /** What the first month ahead holds. */
  first?: FirstMonth,
): Promise<DebtPlans> {
  const [{ debts, needsDetails }, carried] = await Promise.all([
    listDebts(db),
    splitDebts(db, today, today, today),
  ])
  // splitDebts reads every debt listDebts lists, so each has its carried part.
  const carriedOf = new Map(carried.map((debt) => [debt.accountId, debt.paydownCents]))
  const planned = debts.map((debt) => ({ ...debt, carriedCents: carriedOf.get(debt.id)! }))
  const leftOf = new Map((debtsLeft ?? carried).map((debt) => [debt.accountId, debt.paydownCents]))
  // A card paid in full carries nothing, so no plan has anything to pay down on it.
  const owing = debts
    .map((debt) => carriedDebt(debt, leftOf.get(debt.id)!))
    .filter((debt) => debt.balanceCents > 0)
  const plan = (strategy: 'avalanche' | 'snowball' | 'minimums') => {
    // The month by month paths are for the pages that draw one; the debt plans only compare.
    const {
      owedByMonth: _all,
      owedOnEach: _each,
      ...result
    } = planPayoff(owing, extra, strategy, first)
    return { ...result, debtFreeDate: payoffMonth(today, result.months) }
  }
  return {
    debts: planned,
    needsDetails,
    minimumsCents: startingMinimums(debts),
    avalanche: plan('avalanche'),
    snowball: plan('snowball'),
    minimumsOnly: plan('minimums'),
    chosen: strategyFor(order),
  }
}
