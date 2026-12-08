// Avalanche, snowball and minimums-only plans for the owner's debts. Each
// debt is planned from what it carried from the latest statement, the same
// way the money plan's outlook takes it (payoff.ts carriedDebt), so a payoff
// date is the same on every screen. Planning only: nothing here pays.

import type { Db } from '../db/pool.js'
import { addMonths, type IsoDate } from '../lib/dates.js'
import { listDebts, type DebtPlans } from './debts.js'
import { carriedDebt, planPayoff, startingMinimums, type PayoffPlan } from './payoff.js'
import { splitDebts } from './playbook/splitDebts.js'
import type { PayoffOrder } from './savings/planSettings.js'

/** The month a plan finishes in, counted from this month. */
function debtFreeDate(plan: PayoffPlan, today: IsoDate): IsoDate | null {
  return plan.months === null ? null : `${addMonths(today, plan.months).slice(0, 7)}-01`
}

/**
 * Avalanche, snowball and minimums-only plans, paying `extraCents` a month
 * over the minimums, with the one the owner's payoff order picks.
 */
export async function debtPlans(
  db: Db,
  extraCents: number,
  today: IsoDate,
  order: PayoffOrder,
): Promise<DebtPlans> {
  const [{ debts, needsDetails }, carried] = await Promise.all([
    listDebts(db),
    splitDebts(db, today, today),
  ])
  // splitDebts reads every debt listDebts lists, so each has its carried part.
  const carriedOf = new Map(carried.map((debt) => [debt.accountId, debt.paydownCents]))
  const planned = debts.map((debt) => ({ ...debt, carriedCents: carriedOf.get(debt.id)! }))
  // A card paid in full carries nothing, so no plan has anything to pay down on it.
  const owing = planned
    .filter((debt) => debt.carriedCents > 0)
    .map((debt) => carriedDebt(debt, debt.carriedCents))
  const plan = (strategy: 'avalanche' | 'snowball' | 'minimums') => {
    const result = planPayoff(owing, extraCents, strategy)
    return { ...result, debtFreeDate: debtFreeDate(result, today) }
  }
  return {
    debts: planned,
    needsDetails,
    minimumsCents: startingMinimums(debts),
    avalanche: plan('avalanche'),
    snowball: plan('snowball'),
    minimumsOnly: plan('minimums'),
    chosen: order === 'rate' ? 'avalanche' : 'snowball',
  }
}
