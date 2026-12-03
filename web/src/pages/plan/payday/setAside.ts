// What is set aside from each paycheck, as the paycheck plan and the goals
// lead both say it. The playbook's plan shares every goal, trip and yearly
// cost out per paycheck once pay is known; until then the shares stay per
// budget period, so the unit is named from the plan rather than assumed.

import type { PaycheckPlan, PlanLine } from '../../../api/client'

/** The plan's lines that are set aside (goals, trips, yearly costs), leaving the bills out. */
export const setAsideLines = (plan: PaycheckPlan): PlanLine[] =>
  plan.lines.filter((line) => line.kind !== 'bill')

/**
 * What one share is "each" of: a paycheck once pay is known, otherwise the
 * budget period (`periodWord`, like "month"), since shares are not spread to pay yet.
 */
export function setAsideUnit(plan: PaycheckPlan, periodWord: string): string {
  return plan.paycheckCents === null ? periodWord : 'paycheck'
}
