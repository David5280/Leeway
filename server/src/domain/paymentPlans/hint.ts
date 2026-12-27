// Whether a card's minimum gives away a purchase on a payment plan. A bank
// says nothing of a plan, but its month is asked for on top of the card's
// usual lowest payment: a 12 month plan of $1,200 makes a $35 minimum $135.
// A match can be chance, so Leeway only ever asks the owner. Pure.

import { addDays, addMonths, type IsoDate } from '../../lib/dates.js'
import type { BankDetails } from '../liabilities/details.js'
import type { PaymentPlan } from './plan.js'

/** A purchase on a card. */
export interface CardPurchase {
  transactionId: string
  accountId: string
  name: string
  amountCents: number
  date: IsoDate
}

/** A purchase that reads as on a plan, and over how many months. */
export type LikelyPlan = CardPurchase & { months: number }

/** The lengths stores and cards offer. */
const USUAL_MONTHS = [6, 10, 12, 18, 24]

/** The lowest payments cards ask for on a small balance. */
const LOWEST_PAYMENTS_CENTS = [2_500, 2_700, 2_900, 3_000, 3_500, 4_000]

/** Stores offer no plan on less. */
export const LEAST_PLAN_CENTS = 5_000

/** How many months would make this minimum of this purchase; null when none does. */
function monthsBehind(amountCents: number, minimumCents: number): number | null {
  const fits = (months: number) =>
    LOWEST_PAYMENTS_CENTS.some((lowest) => {
      const month = amountCents / months
      return (
        minimumCents === lowest + Math.ceil(month) || minimumCents === lowest + Math.floor(month)
      )
    })
  return USUAL_MONTHS.find(fits) ?? null
}

/** A card, as far as the hint reads it. */
export interface HintedCard {
  id: string
  bankDetails: Pick<BankDetails, 'kind' | 'minimumPaymentCents' | 'lastStatementDate'> | null
  paymentPlans: PaymentPlan[]
}

/**
 * The purchase on the latest statement that its minimum gives away, the
 * largest first; null for a card with a plan entered already, whose minimum
 * is then explained.
 */
export function likelyPlan(card: HintedCard, purchases: CardPurchase[]): LikelyPlan | null {
  const { minimumPaymentCents: minimum, lastStatementDate: billedOn } = card.bankDetails ?? {}
  if (!minimum || !billedOn || card.paymentPlans.length > 0) return null
  const since = addDays(addMonths(billedOn, -1), 1)
  const billed = purchases
    .filter(({ accountId, date }) => accountId === card.id && date >= since && date <= billedOn)
    .sort((a, b) => b.amountCents - a.amountCents)
  for (const purchase of billed) {
    const months = monthsBehind(purchase.amountCents, minimum)
    if (months !== null) return { ...purchase, months }
  }
  return null
}
