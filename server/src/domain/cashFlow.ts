// Safe to spend until the next paycheck: the one figure for what can be
// spent now. Every place that says what is safe to spend (the Overview's
// hero, Budgets, the widget, the check-in, the AI's summary, can-I-afford and
// the actions an assistant calls) reads it from getCashFlow, so none works
// out its own.
//
// It is the cash in checking (each account at the lower of its balance and
// available balance, plus deposits the bank shows on the way in, such as a
// paycheck still pending; never savings, investments or retirement, nor a
// checking account that holds the emergency fund, which is put by), less the
// bills due before payday (a card's or loan's payment due by then among them,
// liabilities/cardDue.ts), less what an overdrawn account needs to get back to
// zero, less what the money plan still sends from checking this pay period
// (playbook/planHold.ts), less what was put on cards since payday
// (cardCharges.ts), and never below zero: what the bills and overdraft
// outrun the cash by is the shortfall, and what everything taken out does is
// uncovered, each a figure of its own.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { paysBills } from './accountKinds.js'
import { listAccounts, type Account } from './accounts.js'
import { dueAmountCents, dueBefore, listBills, type Bill } from './bills.js'
import { readBillsFromCash } from './cardBills.js'
import { chargesToCover, readNewCharges, type CardCharge, type CardCharges } from './cardCharges.js'
import { readFundHome } from './emergencyGoal.js'
import { paymentsDue, type PaymentDue } from './liabilities/cardDue.js'
import { paydayFrom, type Payday, type PaydaySource } from './pay/payday.js'
import { readCurrentPay } from './pay/source.js'
import { planPaymentsDue } from './paymentPlans/ahead.js'
import { readLatestPayday } from './playbook/payPeriod.js'
import { readPlanState, type PlanHold } from './playbook/planHold.js'
import type { Settings } from './settings.js'

export type { Payday, PaydaySource, PlanHold }

export interface BillDue {
  /** The bill, or null for a card's or loan's payment (accountId) or a month of a 0% payment plan. */
  billId: string | null
  /** The card a payment is for; absent for a bill. */
  accountId?: string
  name: string
  dueDate: IsoDate
  /** For a card: what is still owed toward its minimum. */
  amountCents: number
  /** For a card: what is still owed toward its statement balance, which leaves no interest. */
  statementCents?: number | null
  /** For a card: the part of the minimum its 0% payment plans ask for (cardDue.ts). */
  onPlansCents?: number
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
  /**
   * The days safe to spend is spread over: today through the day before
   * payday, never less than one. Every "a day until payday" divides by this.
   */
  daysToSpend: number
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
  /** What was put on each card since payday and checking still has to cover (cardCharges.ts). */
  cardCharges: CardCharge[]
  cardChargesCents: number
  /** The payday the card charges are counted from. */
  cardChargesSince: IsoDate
  /** Cash less the bills before payday, any overdraft, what the plan holds and the card charges, never below zero. */
  safeCents: number
  /** How far all of those together outrun the cash; 0 when they fit or the cash is unknown. */
  uncoveredCents: number
  /**
   * The spending money the paycheck split kept for this pay period still
   * leaves (playbook/planHold.ts), below zero once spent past; null while
   * no split is kept. What can be spent goes by it (spendable.ts).
   */
  planSpendingLeftCents: number | null
  /** How far the bills and overdrafts outrun the cash; 0 when they fit or the cash is unknown. The plan's hold and card charges never add to it. */
  shortfallCents: number
  /** Safe to spend per day until payday, counting today. */
  perDayCents: number
}

const soonestFirst = (due: BillDue[]): BillDue[] =>
  due.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name))

/**
 * The last day whose bills come out of the money there is now: the day before
 * payday. A bill due on payday itself is that paycheck's to pay, by the one
 * rule the paycheck plan (playbook/plan.ts periodBills), its card minimums and
 * the paychecks ahead (horizon/stretches.ts) go by. One due today always
 * counts, since a paycheck expected today may not be in yet, and so does one
 * due the day a budget period's end stands in for payday: no paycheck lands then.
 */
export function lastDayDue(today: IsoDate, { date, source }: Pick<Payday, 'date' | 'source'>) {
  return source === 'period_end' || date <= today ? date : addDays(date, -1)
}

/**
 * Every unpaid bill date up to and including `through`, and every card
 * payment due by then, soonest first, each bill at what it is likely to be
 * that far ahead (dueAmountCents). A card payment counts at what is still
 * owed toward its minimum, the least that has to leave checking.
 */
export function billsBefore(
  bills: Bill[],
  payments: PaymentDue[],
  through: IsoDate,
  today: IsoDate,
): BillDue[] {
  const billDates = bills.flatMap((bill) =>
    dueBefore(bill, addDays(through, 1)).map((dueDate) => ({
      billId: bill.id,
      name: bill.name,
      dueDate,
      amountCents: dueAmountCents(bill, dueDate, today),
      overdue: dueDate < today,
    })),
  )
  const paymentDates = payments
    .filter((payment) => payment.dueDate <= through)
    .map((payment) => ({
      billId: null,
      accountId: payment.accountId,
      name: `${payment.name} payment`,
      dueDate: payment.dueDate,
      amountCents: payment.minimumCents,
      statementCents: payment.statementCents,
      ...(payment.onPlansCents && { onPlansCents: payment.onPlansCents }),
      overdue: payment.overdue,
    }))
  return soonestFirst([...billDates, ...paymentDates])
}

/**
 * Every bill, card payment and month of a payment plan to pay from cash
 * through `through` (billsBefore), read fresh: the one list behind the bills
 * before payday on every screen and the weeks ahead (calendar/forecast.ts). A
 * bill charged to a card leaves checking as the card's payment, so it is
 * counted there, once.
 */
export async function readBillsAhead(
  db: Db,
  accounts: Account[],
  today: IsoDate,
  through: IsoDate,
): Promise<BillDue[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const bills = await readBillsFromCash(db, await listBills(db, today))
  const payments = await paymentsDue(db, accounts, today)
  const onPlans = planPaymentsDue(accounts, through).map((payment) => ({
    ...payment,
    billId: null,
    overdue: false,
  }))
  return soonestFirst([...billsBefore(bills, payments, through, today), ...onPlans])
}

type CheckingAccount = Pick<Account, 'availableCents' | 'balanceCents'> & {
  /** Deposits the bank shows still pending, which neither balance counts yet. */
  pendingInCents?: number
}

/**
 * What one checking account holds to spend, and what it needs to get back
 * to zero: the lower of its balance and available balance, whichever the
 * bank gives. Available below the balance takes out pending charges;
 * available above it is mostly an overdraft line, which is borrowing, not
 * cash. A deposit still pending, such as a paycheck on payday, is on its
 * way in, so it counts, and can bring an overdrawn account back to zero. An
 * account below zero is overdrawn: it holds nothing to spend, and owes that
 * much back, whatever protection shows as available. Idle cash counts
 * checking the same way (idleCashSource.ts).
 */
export function accountCash(account: CheckingAccount): {
  cashCents: number
  overdraftCents: number
} {
  const known = [account.balanceCents, account.availableCents].filter(
    (cents): cents is number => cents !== null,
  )
  const lowest = (known.length > 0 ? Math.min(...known) : 0) + (account.pendingInCents ?? 0)
  return { cashCents: Math.max(0, lowest), overdraftCents: Math.max(0, -lowest) }
}

/**
 * The days money until payday is spread over: today through the day before
 * payday. Today counts as a day to spend, so a payday tomorrow divides by one.
 */
export const daysToSpend = (today: IsoDate, payday: IsoDate): number =>
  Math.max(1, daysBetween(today, payday))

/** What the paycheck split leaves today (playbook/planHold.ts): its holds and spending money. */
export interface PlanLeft {
  holds: PlanHold[]
  spendingLeftCents: number | null
}

/** What has to leave checking before payday, and the cash to do it. */
type MustLeave = Pick<CashFlow, 'cashCents' | 'billsDueCents' | 'overdraftCents'>

/** The cash once what has to leave checking has: below zero is a shortfall. */
export const cashAfterBills = (flow: MustLeave): number =>
  flow.cashCents - flow.billsDueCents - flow.overdraftCents

/**
 * What is left to spend once the plan's hold and the card charges are taken
 * out too, below zero when they outrun the cash: the one sum behind safe to
 * spend, today's and each plan's the owner could pick (savings/moneyPlan.ts).
 */
export const cashLeft = (
  flow: MustLeave & Pick<CashFlow, 'planHeldCents' | 'cardChargesCents'>,
): number => cashAfterBills(flow) - flow.planHeldCents - flow.cardChargesCents

/**
 * Safe to spend from checking, the bills before payday, the payday, what
 * the money plan holds back and leaves to spend (playbook/planHold.ts), and
 * what was put on cards since the last payday. Pure.
 */
export function safeToSpend(
  checking: CheckingAccount[],
  billsDue: BillDue[],
  payday: Payday,
  today: IsoDate,
  plan: PlanLeft = { holds: [], spendingLeftCents: null },
  charges: CardCharges = { since: today, cards: [] },
): CashFlow {
  const planHeld = plan.holds
  const each = checking.map(accountCash)
  const cashCents = each.reduce((sum, account) => sum + account.cashCents, 0)
  const overdraftCents = each.reduce((sum, account) => sum + account.overdraftCents, 0)
  const billsDueCents = billsDue.reduce((sum, bill) => sum + bill.amountCents, 0)
  const cashKnown = checking.some(
    (account) => (account.availableCents ?? account.balanceCents) !== null,
  )
  const planHeldCents = planHeld.reduce((sum, hold) => sum + hold.amountCents, 0)
  const cardChargesCents = charges.cards.reduce((sum, card) => sum + card.amountCents, 0)
  const spokenFor = { cashCents, billsDueCents, overdraftCents, planHeldCents, cardChargesCents }
  const left = cashLeft(spokenFor)
  const safeCents = Math.max(0, left)
  // How far below zero, with no balance to go by never said to be.
  const outrunBy = (cents: number) => (cashKnown ? Math.max(0, -cents) : 0)
  const daysUntilPayday = daysBetween(today, payday.date)
  const days = daysToSpend(today, payday.date)
  return {
    today,
    nextPayday: payday.date,
    paydaySource: payday.source,
    paydayEstimate: payday.estimate,
    expectedPayCents: payday.amountCents,
    daysUntilPayday,
    daysToSpend: days,
    cashKnown,
    ...spokenFor,
    billsDue,
    planHeld,
    cardCharges: charges.cards,
    cardChargesSince: charges.since,
    safeCents,
    uncoveredCents: outrunBy(left),
    planSpendingLeftCents: plan.spendingLeftCents,
    // A shortfall is what must leave checking before payday and cannot: the
    // plan's hold is a choice, and a card's new charges are due later.
    shortfallCents: outrunBy(cashAfterBills(spokenFor)),
    // Today counts as a day to spend, so a payday tomorrow divides by one.
    perDayCents: Math.floor(safeCents / days),
  }
}

/** Days a pending deposit is still taken to be on its way; an older one the bank never settled is not. */
export const PENDING_DAYS = 7

/** Deposits still pending into each account, by account id, from the last PENDING_DAYS days. */
async function pendingDeposits(db: Db, accountIds: string[], today: IsoDate) {
  const { rows } = await db.query<{ accountId: string; cents: string }>(
    `SELECT account_id AS "accountId", -sum(amount_cents) AS cents
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND pending AND amount_cents < 0 AND NOT excluded
       AND date > $2
     GROUP BY account_id`,
    [accountIds, addDays(today, -PENDING_DAYS)],
  )
  return new Map(rows.map((row) => [row.accountId, Number(row.cents)]))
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

/** What was put on the counted cards since the latest payday, less what the bills and the plan hold for each. */
async function readCardCharges(
  db: Db,
  settings: Settings,
  today: IsoDate,
  accounts: Account[],
  held: (BillDue | PlanHold)[],
): Promise<CardCharges> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const since = await readLatestPayday(db, settings, today)
  const cards = accounts.filter((account) => account.kind === 'credit_card')
  const charged = await readNewCharges(
    db,
    cards.map((card) => card.id),
    since,
  )
  const heldFor = new Map<string, number>()
  for (const { accountId, amountCents } of held) {
    if (accountId) heldFor.set(accountId, (heldFor.get(accountId) ?? 0) + amountCents)
  }
  return { since, cards: chargesToCover(cards, charged, heldFor) }
}

/** Safe to spend as of today, read fresh. */
export async function getCashFlow(db: Db, settings: Settings, today: IsoDate): Promise<CashFlow> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const pay = await readCurrentPay(db, settings, today)
  const payday = paydayFrom(pay, settings, today)
  const accounts = await listAccounts(db, false)
  const due = await readBillsAhead(db, accounts, today, lastDayDue(today, payday))
  const plan = await readPlanState(db, settings, today, due, pay)
  const checking = await spendingAccounts(db, settings, today, accounts)
  const pending = await pendingDeposits(
    db,
    checking.map((account) => account.id),
    today,
  )
  const withPending = checking.map((account) => ({
    ...account,
    pendingInCents: pending.get(account.id) ?? 0,
  }))
  const charges = await readCardCharges(db, settings, today, accounts, [...due, ...plan.holds])
  return safeToSpend(withPending, due, payday, today, plan, charges)
}
