// The bills by size: what each costs a month as its share of all the bills
// and subscriptions together (list_bills' own monthly figures and total), so
// the biggest stand out at a glance on Bills and ahead. Pure, so the shares
// and the wording are tested alone.

import type { Bills } from '../../api/client'
import type { StripPart } from '../../components/charts/ShareStrip'
import { shareText } from '../../lib/money'
import { CATEGORY_COLORS } from '../../lib/theme'

/** Subscriptions are one part of the strip; they have their own part of the page. */
export const SUBSCRIPTIONS_KEY = 'subscriptions'
const SUBSCRIPTIONS_COLOR = 'var(--muted)'

/**
 * Each bill (not subscription) as a part, biggest first, each with a color
 * of its own, then the subscriptions as one; nothing without a monthly total.
 */
export function billParts(totals: Bills): StripPart[] {
  const total = totals.monthlyCents
  if (total <= 0) return []
  const bills = totals.bills
    .filter((bill) => bill.kind !== 'subscription' && bill.monthlyCents > 0)
    .sort((a, b) => b.monthlyCents - a.monthlyCents)
    .map((bill, index) => ({
      key: bill.id,
      label: bill.name,
      cents: bill.monthlyCents,
      // The palette in turn, so neighbours in the strip never share a color.
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length]![1],
      part: bill.monthlyCents / total,
    }))
  const subscriptions = totals.subscriptionsMonthlyCents
  if (subscriptions <= 0) return bills
  return [
    ...bills,
    {
      key: SUBSCRIPTIONS_KEY,
      label: 'Subscriptions',
      cents: subscriptions,
      color: SUBSCRIPTIONS_COLOR,
      part: subscriptions / total,
    },
  ]
}

/** What the two biggest come to: "MSE Loan and Hyundai are 63% of it."; null with fewer than two. */
export function biggestWords(parts: readonly StripPart[]): string | null {
  const [first, second] = [...parts].sort((a, b) => b.cents - a.cents)
  if (!first || !second) return null
  return `${first.label} and ${second.label} are ${shareText(first.part + second.part)} of it.`
}
