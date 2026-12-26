// One paycheck's spending beyond the tracked bills, for the paycheck split
// (split.ts): essentials and fun money, from the budgets. Pure.
//
// Each flexible budget (closeOut.ts isFlexible) counts one paycheck's share,
// less the share of any bill paid from cash and filed under it, since that
// bill is a line of its own (one charged to a card is not, so its budget keeps
// it). Essential categories (essentials.ts) make essentials, and so do bank
// fees and card interest, a cost of carrying debt rather than a choice; the
// rest make fun money. Without budgets, essentials is what is usually spent
// beyond the bills and there is no fun money line.

import { convertBudget, convertCadence, type Cadence } from '../../lib/periods.js'
import type { Bill } from '../bills.js'
import type { Category } from '../categories.js'
import { isFlexible } from './closeOut.js'
import type { SplitSpending } from './split.js'

export interface SpendingInputs {
  categories: Category[]
  /** The tracked bills paid from cash (cardBills.ts), the ones the split gives a line. */
  bills: Pick<Bill, 'categoryId' | 'monthlyCents'>[]
  /** The essential categories; null counts every one as essential. */
  essentialIds: Set<string> | null
  payCadence: Cadence
  /** Usual spending in one pay period beyond the bills; null with too little history. */
  everydayCents: number | null
  /** The card interest in it. */
  interestCents: number
}

/**
 * A category of bank fees and card interest (every bank code a BANK_FEES
 * one, as the starter Fees category is): owed whatever the owner chooses,
 * so never fun money, whatever they count as essential.
 */
export const isFees = (category: Pick<Category, 'providerCategories'>): boolean =>
  category.providerCategories.length > 0 &&
  category.providerCategories.every((code) => code.startsWith('BANK_FEES'))

/**
 * Whether spending in a category is essential to the paycheck split; the rest
 * is fun money. With no essential categories to go by (null), all of it is.
 */
export const isEssential = (
  category: Pick<Category, 'id' | 'providerCategories'>,
  essentialIds: ReadonlySet<string> | null,
): boolean => essentialIds === null || essentialIds.has(category.id) || isFees(category)

/** Each category's share of the tracked bills filed under it, per paycheck. */
function billShares(inputs: SpendingInputs): Map<string, number> {
  const shares = new Map<string, number>()
  for (const bill of inputs.bills) {
    if (bill.categoryId === null) continue
    const share = convertCadence(bill.monthlyCents, 'month', inputs.payCadence)
    shares.set(bill.categoryId, (shares.get(bill.categoryId) ?? 0) + share)
  }
  return shares
}

/** Essentials and fun money for one paycheck; null without budgets or a spending history. */
export function splitSpending(inputs: SpendingInputs): SplitSpending | null {
  const flexible = inputs.categories.filter(isFlexible)
  if (flexible.length === 0) {
    if (inputs.everydayCents === null) return null
    const { everydayCents: essentialsCents, interestCents } = inputs
    return { essentialsCents, funCents: 0, funCategoryIds: [], fromBudgets: false, interestCents }
  }
  const shares = billShares(inputs)
  const spending: SplitSpending = {
    essentialsCents: 0,
    funCents: 0,
    funCategoryIds: [],
    fromBudgets: true,
    interestCents: 0,
  }
  for (const category of flexible) {
    const budget = convertBudget(category.budgetCents!, category.budgetCadence, inputs.payCadence)
    const cents = Math.max(0, budget - (shares.get(category.id) ?? 0))
    if (isEssential(category, inputs.essentialIds)) {
      spending.essentialsCents += cents
      if (isFees(category)) spending.interestCents += cents
    } else {
      spending.funCents += cents
      spending.funCategoryIds.push(category.id)
    }
  }
  return spending
}
