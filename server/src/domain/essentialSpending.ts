// How much of a stretch's spending is essential, and which tracked bills are.
// The owner's pick counts the categories they ticked, whole, and nothing
// else. Leeway's own find counts its essential categories whole and, in
// every other spending category, the loan and child care payments by their
// own bank code: a student loan in the starter "Debt payments", child care
// in "Services". An unfiled payment counts under any essential code. A card
// payment is never essential, either side, even to a card Leeway cannot see:
// the totals read here already leave them out (the skipAll rule in
// categoryTotals.ts), since a payment says nothing of which purchases it
// paid for. Where nothing reads as essential, all spending counts instead,
// card payments included (essentialMonths.ts). Pure.

import { sum } from '../lib/money.js'
import type { CategoryTotal } from './budget.js'
import type { Bill } from './bills.js'
import type { Category } from './categories.js'
import { essentialIdsOf, nameIsEssential, nameSaysLoan } from './essentials.js'

/** A stretch's totals by category, beside the part of each that is essential by its code. */
export interface MonthSpending {
  totals: CategoryTotal[]
  /** Each category's net (null for unfiled) of payments essential by code (essentialCoded.ts). */
  essentialCoded: CategoryTotal[]
}

/**
 * The essential categories the owner picked that still exist as spending
 * categories, or null when there is no pick to go by, so the essentials are
 * found instead (essentialIdsOf in essentials.ts). Settings can hold ids of
 * categories since deleted or replaced, so only current ones count, and a
 * pick with none left is no pick rather than no essentials.
 */
export function currentEssentials(
  categories: Category[],
  essentialIds: string[] | null,
): Set<string> | null {
  if (essentialIds === null) return null
  const picked = new Set(essentialIds)
  const current = categories.filter((c) => c.kind === 'expense' && picked.has(c.id))
  return current.length ? new Set(current.map((c) => c.id)) : null
}

/** What counts as essential, worked out once for a set of categories and a pick. */
interface EssentialCount {
  /** The categories counted whole; null when all spending counts. */
  whole: Set<string> | null
  /** Where coded payments count too (null for unfiled): only in Leeway's own find. */
  inPart: Set<string | null>
}

/** What counts as essential for these categories and the owner's pick, if any. */
function essentialCount(categories: Category[], essentialIds: string[] | null): EssentialCount {
  const picked = currentEssentials(categories, essentialIds)
  const whole = essentialIdsOf(categories, picked)
  // The owner's pick is exactly what they ticked; all spending counting holds every part already.
  if (picked !== null || whole === null) return { whole, inPart: new Set() }
  const others = categories.filter((c) => c.kind === 'expense' && !whole.has(c.id))
  return { whole, inPart: new Set([null, ...others.map((c) => c.id)]) }
}

/** The sum of the totals filed under any of these categories (null for unfiled). */
function sumIn(totals: CategoryTotal[], ids: ReadonlySet<string | null>): number {
  return totals
    .filter((total) => ids.has(total.categoryId))
    .reduce((sum, total) => sum + total.amountCents, 0)
}

/**
 * Essential spending in one stretch: the whole categories, plus, in Leeway's
 * own find, the coded payments elsewhere. All of `spentCents` counts when
 * nothing reads as essential.
 */
export function essentialSpending(
  categories: Category[],
  month: MonthSpending,
  essentialIds: string[] | null,
  spentCents: number,
): number {
  const { whole, inPart } = essentialCount(categories, essentialIds)
  if (whole === null) return spentCents
  return sumIn(month.totals, whole) + sumIn(month.essentialCoded, inPart)
}

/**
 * The categories counted in part over these months, by name: not essential
 * as a whole, but holding loan or child care payments, in Leeway's own find.
 */
export function partlyCounted(
  categories: Category[],
  months: MonthSpending[],
  essentialIds: string[] | null,
  /** Categories whose bills count past what the months show (billsPastSpending). */
  withBills: string[] = [],
): string[] {
  const { inPart } = essentialCount(categories, essentialIds)
  const coded = months.flatMap((month) => month.essentialCoded)
  return categories
    .filter((c) => inPart.has(c.id))
    .filter((c) => withBills.includes(c.id) || sumIn(coded, new Set([c.id])) > 0)
    .map((c) => c.name)
}

type EssentialBill = Pick<Bill, 'kind' | 'categoryId' | 'name' | 'monthlyCents'>

/**
 * The tracked bills that are essential. A subscription never is. A bill
 * counts when it has no category, or its category counts whole; in Leeway's
 * own find, one named as an essential cost or a loan ("Student loan",
 * "Smith loan payment") counts in any category, as a loan payment does.
 */
function essentialBills<B extends EssentialBill>(
  bills: B[],
  { whole, inPart }: EssentialCount,
): B[] {
  return bills.filter((bill) => {
    if (bill.kind === 'subscription') return false
    if (bill.categoryId === null || whole === null || whole.has(bill.categoryId)) return true
    return inPart.has(bill.categoryId) && (nameIsEssential(bill.name) || nameSaysLoan(bill.name))
  })
}

/** Essential bills a month, which size the fund before a whole month of spending says. */
export function essentialBillsCents(
  bills: EssentialBill[],
  categories: Category[],
  essentialIds: string[] | null,
): number {
  const essential = essentialBills(bills, essentialCount(categories, essentialIds))
  return sum(essential.map((bill) => bill.monthlyCents))
}

/**
 * Bills a month that have to be paid and essentials do not count: one filed
 * elsewhere, or under nothing. Subscriptions can stop, so they are never in it.
 */
export function billsLeftOutCents(
  bills: EssentialBill[],
  categories: Category[],
  essentialIds: string[] | null,
): number {
  const count = essentialCount(categories, essentialIds)
  // All spending counting holds every bill.
  if (count.whole === null) return 0
  const counted = essentialBills(bills, count).filter((bill) => bill.categoryId !== null)
  const left = bills.filter((bill) => bill.kind === 'bill' && !counted.includes(bill))
  return sum(left.map((bill) => bill.monthlyCents))
}

/** What essential bills cost past what recent months show, and the categories it is in. */
export interface BillsPast {
  cents: number
  categoryIds: string[]
}

/**
 * What the essential bills cost a month past what these months show spent in
 * their categories: a loan that began since, one paid through an app no bank
 * code names, or a price that rose. Each category counts the higher of the
 * two, so a payment is never counted twice. A bill with no category is left
 * out, since nothing says where its payments are filed.
 */
export function billsPastSpending(
  bills: EssentialBill[],
  categories: Category[],
  months: MonthSpending[],
  essentialIds: string[] | null,
): BillsPast {
  const count = essentialCount(categories, essentialIds)
  const { whole } = count
  // All spending counting holds every bill paid already.
  if (whole === null || months.length === 0) return { cents: 0, categoryIds: [] }
  const essential = essentialBills(bills, count)
  const shownIn = (id: string) => {
    const counted = months.flatMap((month) => (whole.has(id) ? month.totals : month.essentialCoded))
    return Math.round(sumIn(counted, new Set([id])) / months.length)
  }
  const past = categories
    .map(({ id }) => {
      const inIt = essential.filter((bill) => bill.categoryId === id)
      return { id, cents: sum(inIt.map((bill) => bill.monthlyCents)) - shownIn(id) }
    })
    // Most categories hold no bill, and spending past a bill counts already.
    .filter(({ cents }) => cents > 0)
  return { cents: sum(past.map(({ cents }) => cents)), categoryIds: past.map(({ id }) => id) }
}
