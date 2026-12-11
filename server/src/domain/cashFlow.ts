// Safe to spend until the next paycheck: the one figure for what can be
// spent now. Every place that says what is safe to spend (the Overview's
// hero, Budgets, the widget, the check-in, the AI's summary, can-I-afford and
// the actions an assistant calls) reads it from getCashFlow, so none works
// out its own.
//
// It is the cash in checking (each account at the lower of its balance and
// available balance; never savings, investments or retirement, nor a checking
// account that holds the emergency fund, which is put by), less the
// bills due by payday (a card's or loan's payment due by then among them,
// liabilities/cardDue.ts), less what an overdrawn account needs to get back to
// zero, less what the money plan still sends from checking this pay period
// (playbook/planHold.ts), and never below zero: what the bills and overdraft
// outrun the cash by is the shortfall, a figure of its own.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { paysBills } from './accountKinds.js'
import { listAccounts, type Account } from './accounts.js'
import { dueBefore, listBills, type Bill } from './bills.js'
import { readBillsFromCash } from './cardBills.js'
import { readFundHome } from './emergencyGoal.js'
import { paymentsDue, type PaymentDue } from './liabilities/cardDue.js'
import { paydayFrom, type Payday, type PaydaySource } from './pay/payday.js'
import { readCurrentPay } from './pay/source.js'
import { readPlanHolds, type PlanHold } from './playbook/planHold.js'
import type { Settings } from './settings.js'

export type { Payday, PaydaySource, PlanHold }

export interface BillDue {
  /** The bill, or null for a card's or loan's payment (accountId). */
  billId: string | null
  /** The card a payment is for; absent for a bill. */
  accountId?: string
  name: string
  dueDate: IsoDate
  /** For a card: what is still owed toward its minimum. */
  amountCents: number
  /** For a card: what is still owed toward its statement balance, which leaves no interest. */
  statementCents?: number | null
  overdue: boolean
}

export interface CashFlow {
  today: IsoDate
  nextPayday: IsoDate
  paydaySource: PaydaySource
  /** True while the main employer's cadence is unconfirmed, so the payday is a cautious projection. */
  paydayEstimate: boolean
  /** A usual paycheck from the current employer, when paychecks were found. */
  expectedPayCents: number | null
  daysUntilPayday: number
  /** Whether any counted checking account has a balance: without one, the cash is unknown, not zero. */
  cashKnown: boolean
  /** Cash in counted checking accounts: each at the lower of its two balances, never below zero. */
  cashCents: number
  billsDue: BillDue[]
  billsDueCents: number
  /** What overdrawn checking accounts need to get back to zero. */
  overdraftCents: number
  /** What the money plan still sends from checking this pay period: cards beyond the minimums above, and savings. */
  planHeld: PlanHold[]
  planHeldCents: number
  /** Cash less the bills before payday, any overdraft and what the plan holds, never below zero. */
  safeCents: number
  /** How far the bills and overdrafts outrun the cash; 0 when they fit or the cash is unknown. The plan's hold never adds to it. */
  shortfallCents: number
  /** Safe to spend per day until payday, counting today. */
  perDayCents: number
}

/**
 * Every unpaid bill date up to and including payday, and every card
 * payment due by then, soonest first. A bill due on payday itself counts:
 * nothing says the paycheck lands before it comes out, and a payday that is
 * only an estimate may come later still. A payment counts at what is still
 * owed toward its minimum, the least that has to leave checking.
 */
export function billsBefore(
  bills: Bill[],
  payments: PaymentDue[],
  payday: IsoDate,
  today: IsoDate,
): BillDue[] {
  const billDates = bills.flatMap((bill) =>
    dueBefore(bill, addDays(payday, 1)).map((dueDate) => ({
      billId: bill.id,
      name: bill.name,
      dueDate,
      amountCents: bill.amountCents,
      overdue: dueDate < today,
    })),
  )
  const paymentDates = payments
    .filter((payment) => payment.dueDate <= payday)
    .map((payment) => ({
      billId: null,
      accountId: payment.accountId,
      name: `${payment.name} payment`,
      dueDate: payment.dueDate,
      amountCents: payment.minimumCents,
      statementCents: payment.statementCents,
      overdue: payment.overdue,
    }))
  return [...billDates, ...paymentDates].sort(
    (a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name),
  )
}

type CheckingAccount = Pick<Account, 'availableCents' | 'balanceCents'>

/**
 * What one checking account holds to spend, and what it needs to get back
 * to zero: the lower of its balance and available balance, whichever the
 * bank gives. Available below the balance takes out pending charges;
 * available above it is mostly an overdraft line, which is borrowing, not
 * cash. An account with either below zero is overdrawn: it holds nothing to
 * spend, and owes that much back, whatever protection shows as available.
 * Idle cash counts checking the same way (idleCashSource.ts).
 */
export function accountCash(account: CheckingAccount): {
  cashCents: number
  overdraftCents: number
} {
  const known = [account.balanceCents, account.availableCents].filter(
    (cents): cents is number => cents !== null,
  )
  const lowest = known.length > 0 ? Math.min(...known) : 0
  return { cashCents: Math.max(0, lowest), overdraftCents: Math.max(0, -lowest) }
}

/**
 * Safe to spend from checking, the bills before payday, the payday and what
 * the money plan holds back (playbook/planHold.ts). Pure.
 */
export function safeToSpend(
  checking: CheckingAccount[],
  billsDue: BillDue[],
  payday: Payday,
  today: IsoDate,
  planHeld: PlanHold[] = [],
): CashFlow {
  const each = checking.map(accountCash)
  const cashCents = each.reduce((sum, account) => sum + account.cashCents, 0)
  const overdraftCents = each.reduce((sum, account) => sum + account.overdraftCents, 0)
  const billsDueCents = billsDue.reduce((sum, bill) => sum + bill.amountCents, 0)
  const cashKnown = checking.some(
    (account) => (account.availableCents ?? account.balanceCents) !== null,
  )
  const planHeldCents = planHeld.reduce((sum, hold) => sum + hold.amountCents, 0)
  // A shortfall is what must leave checking and cannot: the plan's hold is
  // a choice the owner can change, so it lowers safe to spend but is never short.
  const left = cashCents - billsDueCents - overdraftCents
  const safeCents = Math.max(0, left - planHeldCents)
  const daysUntilPayday = daysBetween(today, payday.date)
  return {
    today,
    nextPayday: payday.date,
    paydaySource: payday.source,
    paydayEstimate: payday.estimate,
    expectedPayCents: payday.amountCents,
    daysUntilPayday,
    cashKnown,
    cashCents,
    billsDue,
    billsDueCents,
    overdraftCents,
    planHeld,
    planHeldCents,
    safeCents,
    // With no balance to go by, bills cannot be said to outrun it.
    shortfallCents: cashKnown ? Math.max(0, -left) : 0,
    // Today counts as a day to spend, so a payday tomorrow divides by one.
    perDayCents: Math.floor(safeCents / Math.max(1, daysUntilPayday)),
  }
}

/** The next payday, from the current employer's paychecks or the budget period. */
async function nextPayday(db: Db, settings: Settings, today: IsoDate): Promise<Payday> {
  return paydayFrom(await readCurrentPay(db, settings, today), settings, today)
}

/**
 * The accounts bills and everyday spending come out of: checking, less any
 * that holds the emergency fund, which is put by. One rule for safe to
 * spend and the paycheck split (playbook/carried.ts).
 */
export async function spendingAccounts(
  db: Db,
  settings: Settings,
  today: IsoDate,
  accounts: Account[],
): Promise<Account[]> {
  const fund = await readFundHome(db, settings, today)
  return accounts.filter((a) => paysBills(a) && !fund.accountIds.includes(a.id))
}

/** Safe to spend as of today, read fresh. */
export async function getCashFlow(db: Db, settings: Settings, today: IsoDate): Promise<CashFlow> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const payday = await nextPayday(db, settings, today)
  // A bill charged to a card leaves checking as the card's payment, counted below.
  const bills = await readBillsFromCash(db, await listBills(db, today))
  const accounts = await listAccounts(db, false)
  const payments = await paymentsDue(db, accounts, today)
  const due = billsBefore(bills, payments, payday.date, today)
  const held = await readPlanHolds(db, settings, today, due)
  return safeToSpend(
    await spendingAccounts(db, settings, today, accounts),
    due,
    payday,
    today,
    held,
  )
}
