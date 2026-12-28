// What the banks show over a pay period, for following the paycheck split
// (progress.ts): bills paid, what was paid into each card and loan, money put
// by (savings, investments and wherever the emergency fund sits), and
// spending as the budget's room counts it, with fun money's part of it. The
// same read serves the pay period still running (up to today) and one that
// has closed (payday history).

import type { Db } from '../../db/pool.js'
import { addDays, type IsoDate } from '../../lib/dates.js'
import { isSavingsKind } from '../accountKinds.js'
import { listAccounts, type Account } from '../accounts.js'
import { billCategoryIds, covers, listEveryBill, type Bill } from '../bills.js'
import { everydayByCategory, isBillsCategory, type CategoryTotal } from '../budget.js'
import { listCategories } from '../categories.js'
import { categoryTotalsByRange } from '../categoryTotals.js'
import { readFundHome } from '../emergencyGoal.js'
import { centsByAccount, listedPayments, paymentsOnTheWay } from '../liabilities/onTheWay.js'
import type { Settings } from '../settings.js'
import { billKey, type ProgressFacts } from './progress.js'
import type { PaycheckSplit, SplitLine } from './split.js'
import type { Window } from './window.js'

/**
 * How far each card or loan came down over a window, by account id: every
 * payment and refund in, less every charge, interest and fee. New charges
 * are everyday spending already, so paying them off is not paying down debt.
 * Positive only when the debt fell; a pending one counts, as checking's
 * balance already shows it gone.
 */
export async function paidDownBetween(
  db: Db,
  accountIds: string[],
  { start, end }: Window,
): Promise<Map<string, number>> {
  const { rows } = await db.query<{ accountId: string; cents: string }>(
    `SELECT account_id AS "accountId", -sum(amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND date < $3 AND NOT excluded
     GROUP BY account_id`,
    [accountIds, start, end],
  )
  return new Map(rows.map((row) => [row.accountId, Math.max(0, Number(row.cents))]))
}

/**
 * What was paid into each card or loan over a window, by account id: every
 * payment and refund in, with new charges left out. This is how far a card's
 * step in the paycheck plan got. That step pays the statement balance or
 * what was carried, and new charges are not part of it: they are this
 * paycheck's spending already, and the next statement's to pay. A pending
 * payment counts, and so does one on its way that the card does not list yet
 * (liabilities/onTheWay.ts), as checking's balance already shows both gone.
 */
export async function paidIntoBetween(
  db: Db,
  accountIds: string[],
  window: Window,
  today: IsoDate,
): Promise<Map<string, number>> {
  const listed = await listedPayments(db, accountIds, window)
  const onTheWay = (await paymentsOnTheWay(db, today)).filter(
    ({ accountId, date }) =>
      accountIds.includes(accountId) && date >= window.start && date < window.end,
  )
  return centsByAccount([...listed, ...onTheWay])
}

/**
 * The accounts money put by sits in: savings and investments, and whatever
 * holds the emergency fund, such as a checking account the owner picked for
 * it. Payday history and the split's progress both count saving from these.
 */
export async function putByAccountIds(
  db: Db,
  settings: Settings,
  today: IsoDate,
  accounts: Pick<Account, 'id' | 'kind'>[],
): Promise<string[]> {
  const home = await readFundHome(db, settings, today)
  const saving = accounts.filter((account) => isSavingsKind(account.kind)).map((a) => a.id)
  return [...new Set([...saving, ...home.accountIds])]
}

/**
 * What moved into the accounts money is put by in over a window, less
 * what moved out, across them all: a move from one to another puts nothing
 * new away. Only transfers count, so interest and gains are not money put away.
 */
export async function savedBetween(
  db: Db,
  accountIds: string[],
  { start, end }: Window,
): Promise<number> {
  const { rows } = await db.query<{ cents: string | null }>(
    `SELECT -sum(amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND date < $3 AND NOT excluded
       AND provider_category_primary IN ('TRANSFER_IN', 'TRANSFER_OUT')`,
    [accountIds, start, end],
  )
  // No transfers at all sums to null, which reads as 0.
  return Math.max(0, Number(rows[0]!.cents))
}

/**
 * The window a pay period's facts are read over: from payday up to the next
 * one, or up to today while it is still running.
 */
export function readWindow(period: Window, today: IsoDate): Window {
  const tomorrow = addDays(today, 1)
  return { start: period.start, end: period.end < tomorrow ? period.end : tomorrow }
}

/** The split's bill lines that their bill's latest payment, as of `asOf`, covers. */
function paidBillLines(lines: SplitLine[], bills: Bill[]): SplitLine[] {
  const byName = new Map(bills.map((bill) => [bill.name, bill]))
  return lines.filter((line) => {
    const bill = byName.get(line.label)
    return line.kind === 'bill' && bill && line.dueDate !== null && covers(bill, line.dueDate)
  })
}

/** What was spent in the fun money categories; never below 0, as refunds can net it. */
export function funSpent(
  totals: { categoryId: string | null; amountCents: number }[],
  funCategoryIds: string[],
): number {
  const fun = new Set(funCategoryIds)
  const cents = totals
    .filter((total) => total.categoryId !== null && fun.has(total.categoryId))
    .reduce((sum, total) => sum + total.amountCents, 0)
  return Math.max(0, cents)
}

/**
 * The window paying down and saving count over: the pay period, or on an older
 * split made after payday, from that day. Those sized their card and savings
 * lines without what was sent before, so counting it would mark lines done too
 * soon; one made now has it on its lines (alreadySent.ts).
 */
export const balanceWindow = (window: Window, plannedOn: IsoDate | undefined): Window =>
  plannedOn !== undefined && plannedOn > window.start ? { ...window, start: plannedOn } : window

/** A bill line of the split, in the category its bill is filed under. */
export type BillAmount = Pick<CategoryTotal, 'categoryId' | 'amountCents'>

/** What was spent against the split over one window. */
export interface PlanSpent {
  /** Everything spent of its essentials and fun money; never below 0. */
  spentCents: number
  /** The same by category, a refunded one below zero. */
  byCategory: Map<string | null, number>
  /** Every category's total in the window, which fun money's part comes from. */
  totals: CategoryTotal[]
}

/**
 * What was spent against the split in each window, in their order: everyday
 * spending as the budget's room counts it, so the split and the budget agree,
 * less the split's own bill lines paid in it. With it, the bill lines still
 * to be paid that would count as everyday spending otherwise (billsAhead).
 */
export async function planSpentByWindow(
  db: Db,
  settings: Settings,
  { lines }: Pick<PaycheckSplit, 'lines'>,
  bills: Bill[],
  windows: Window[],
): Promise<{ spent: PlanSpent[]; billsAhead: BillAmount[] }> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const categories = await listCategories(db)
  const billCategories = await billCategoryIds(db)
  const totalsByWindow = await categoryTotalsByRange(db, windows, settings.includePending)
  // A bill line is a line of its own, so its payment comes off the spending,
  // unless its category is bills, which spending leaves out already.
  const asBills = new Set(
    categories.filter((c) => isBillsCategory(c, billCategories)).map((c) => c.id),
  )
  const byName = new Map(bills.map((bill) => [bill.name, bill]))
  const paid = new Set(paidBillLines(lines, bills))
  const counted = lines.flatMap((line) => {
    const bill = line.kind === 'bill' ? byName.get(line.label) : undefined
    if (!bill || (bill.categoryId !== null && asBills.has(bill.categoryId))) return []
    const { categoryId, lastPaidDate: paidOn } = bill
    return [{ categoryId, amountCents: line.amountCents, paidOn, isPaid: paid.has(line) }]
  })
  const spent = windows.map(({ start, end }, i): PlanSpent => {
    const totals = totalsByWindow[i]!
    const byCategory = everydayByCategory(categories, totals, billCategories)
    let spentCents = [...byCategory.values()].reduce((sum, cents) => sum + cents, 0)
    for (const { categoryId, amountCents, paidOn, isPaid } of counted) {
      // A bill paid early, before payday, was never in this period's spending.
      if (!isPaid || paidOn === null || paidOn < start || paidOn >= end) continue
      spentCents -= amountCents
      byCategory.set(categoryId, (byCategory.get(categoryId) ?? 0) - amountCents)
    }
    return { spentCents: Math.max(0, spentCents), byCategory, totals }
  })
  return { spent, billsAhead: counted.filter((bill) => !bill.isPaid) }
}

/** Everything the split's progress needs over a pay period, as of today. */
export async function readProgressFacts(
  db: Db,
  settings: Settings,
  split: Pick<PaycheckSplit, 'lines' | 'funCategoryIds' | 'plannedOn'>,
  period: Window,
  today: IsoDate,
): Promise<ProgressFacts> {
  const window = readWindow(period, today)
  const balances = balanceWindow(window, split.plannedOn)
  // One at a time: db may be a transaction's client, which runs one query at once.
  const bills = await listEveryBill(db, addDays(window.end, -1))
  const paid = paidBillLines(split.lines, bills)
  const accounts = await listAccounts(db, false)
  const owing = accounts.filter((account) => account.type === 'credit' || account.type === 'loan')
  const saving = await putByAccountIds(db, settings, today, accounts)
  const {
    spent: [spent],
  } = await planSpentByWindow(db, settings, split, bills, [window])
  return {
    paidBills: new Set(paid.map((line) => billKey(line.label, line.dueDate))),
    paidByAccount: await paidIntoBetween(db, ids(owing), balances, today),
    savedCents: await savedBetween(db, saving, balances),
    spentCents: spent!.spentCents,
    funSpentCents: funSpent(spent!.totals, split.funCategoryIds),
  }
}

export const ids = (accounts: { id: string }[]) => accounts.map((account) => account.id)
