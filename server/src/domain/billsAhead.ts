// What is due up to a day: the bills and card payments that leave checking,
// and the bills charged to a card. Safe to spend (cashFlow.ts), the paychecks
// ahead (horizon/readStretches.ts) and the weeks ahead (calendar/forecast.ts)
// all read these two lists, so a bill is in one of them and never both.

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import type { Account } from './accounts.js'
import { dueAmountCents, dueBefore, isOverdue, listBills, type Bill } from './bills.js'
import { billsOnCards, readBillsFromCash } from './cardBills.js'
import { paymentsDue, type PaymentDue } from './liabilities/cardDue.js'
import { planPaymentsDue } from './paymentPlans/ahead.js'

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

/** A bill charged to a card, on a day it is due. */
export interface CardBill extends BillDue {
  billId: string
  /** The card it rides on. */
  cardId: string
  cardName: string
}

const soonestFirst = <Due extends BillDue>(due: Due[]): Due[] =>
  due.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name))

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
      overdue: isOverdue(bill, dueDate, today),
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

/**
 * Every bill still to be charged to one of these accounts' cards through
 * `through`, read fresh, each with its card. It leaves checking later, as part of that card's payment, and
 * no balance shows it yet, so whoever counts what is free to spend has to take
 * it out here. Once charged it is one of the card's charges (cardCharges.ts)
 * and its date moves on, so it is never counted twice.
 */
export async function readCardBills(
  db: Db,
  accounts: Account[],
  today: IsoDate,
  through: IsoDate,
): Promise<CardBill[]> {
  const names = new Map(accounts.map((account) => [account.id, account.name]))
  const cardBills = billsOnCards(await listBills(db, today), accounts).flatMap((bill) =>
    billsBefore([bill], [], through, today).map((due) => ({
      ...due,
      billId: bill.id,
      cardId: bill.accountId,
      cardName: names.get(bill.accountId)!,
    })),
  )
  return soonestFirst(cardBills)
}
