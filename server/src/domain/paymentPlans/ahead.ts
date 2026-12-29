// What payment plans ask for in the months ahead. The one the latest statement
// asked for is inside that card's minimum already (liabilities/cardDue.ts), so
// these are the ones after it. Nothing else counts them: the purchase itself
// was spending on the day it was made. Pure.

import { addMonths, type IsoDate } from '../../lib/dates.js'
import type { FreeMoney } from '../retirement/freeMoney.js'
import {
  monthlyPayment,
  planPayment,
  plansLeft,
  type PaymentPlan,
  type PlannedCard,
} from './plan.js'

/** What the plans take each month, and when each one's payments stop. */
export type OnPlans = Pick<FreeMoney, 'monthlyCents' | 'endings'>

/** Every plan's payments still to come: a month of each, and the months until its last. */
export function onPlans(cards: PlannedCard[]): OnPlans {
  const endings = cards.flatMap(plansLeft).map((plan) => ({
    name: plan.name,
    monthlyCents: monthlyPayment(plan),
    inMonths: plan.paymentsLeft,
  }))
  return { monthlyCents: endings.reduce((sum, one) => sum + one.monthlyCents, 0), endings }
}

/** The same for a purchase still to be made, all of its payments ahead. */
export function planToCome(plan: Pick<PaymentPlan, 'name' | 'amountCents' | 'months'>): OnPlans {
  const { name, months } = plan
  const monthlyCents = monthlyPayment(plan)
  return { monthlyCents, endings: [{ name, monthlyCents, inMonths: months }] }
}

/** The free money once the plans are paid each month, theirs too as each ends. */
export const besidePlans = <Free extends FreeMoney>(free: Free, plans: OnPlans): Free => ({
  ...free,
  monthlyCents: free.monthlyCents - plans.monthlyCents,
  endings: [...free.endings, ...plans.endings],
})

/** One month's payment on a plan, due with its card's statement. */
export interface PlanPaymentDue {
  name: string
  dueDate: IsoDate
  amountCents: number
}

type DueCard = PlannedCard & {
  bankDetails: { nextPaymentDueDate: IsoDate | null } | null
}

/** The payments statements still to come will ask for, due up to and including this day. */
export function planPaymentsDue(cards: DueCard[], through: IsoDate): PlanPaymentDue[] {
  return cards.flatMap((card) => {
    const nextDue = card.bankDetails?.nextPaymentDueDate
    if (!nextDue) return []
    return plansLeft(card).flatMap((plan) =>
      Array.from({ length: plan.paymentsLeft }, (_, index) => ({
        name: plan.name,
        dueDate: addMonths(nextDue, index + 1),
        amountCents: planPayment(plan, plan.months - plan.paymentsLeft + index + 1),
      })).filter((payment) => payment.dueDate <= through && payment.amountCents > 0),
    )
  })
}
