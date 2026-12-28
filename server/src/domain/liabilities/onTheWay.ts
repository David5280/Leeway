// Card payments on their way: money that has left checking for a card whose
// payment the banks do not list on the card yet. A bank takes a payment out of
// checking's available balance, and may name it as the card's last payment, a
// day or two before the transaction itself shows. Until then safe to spend
// would take the same payment out twice: once from the cash, and once as
// money the paycheck plan still holds for the card.
//
// Three things tell, each ending once the payment shows on the card:
//   - the bank names it as the card's last payment;
//   - checking lists a card payment that no card shows arriving;
//   - checking holds money no pending charge explains, and it comes to the
//     cent to steps of the paycheck plan still to be paid (with any payment
//     told by the first). Any other amount could be anything, so it is left alone.

import type { Db } from '../../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../../lib/dates.js'
import { paysBills } from '../accountKinds.js'
import { listAccounts, type Account } from '../accounts.js'
import { readCurrentKept } from '../playbook/keptPlans.js'
import { PAIR_WINDOW_DAYS } from '../transferPairs.js'
import { CARD_PAYMENT_CODE } from '../transfers.js'

export interface CardPayment {
  /** The card or loan it pays. */
  accountId: string
  cents: number
  /** When the bank says it was made; today when only checking's balance tells. */
  date: IsoDate
}

/** A payment out of checking this many days old has shown on its card, or never will. */
const RECENT_DAYS = 7

/** The most payments one amount is tried against, so the ways to add them up stay few. */
const MOST_PAYMENTS = 10

/** What was paid into each account over a window, as its transactions list it: money in, new charges left out. */
export async function listedPayments(
  db: Db,
  accountIds: string[],
  { start, end }: { start: IsoDate; end: IsoDate },
): Promise<CardPayment[]> {
  const { rows } = await db.query<{ accountId: string; cents: string; date: IsoDate }>(
    `SELECT account_id AS "accountId", -amount_cents AS cents, date
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND date < $3 AND NOT excluded
       AND amount_cents < 0`,
    [accountIds, start, end],
  )
  return rows.map((row) => ({ ...row, cents: Number(row.cents) }))
}

/** Payments added up by the account they pay. */
export function centsByAccount(payments: CardPayment[]): Map<string, number> {
  const byAccount = new Map<string, number>()
  for (const { accountId, cents } of payments) {
    byAccount.set(accountId, (byAccount.get(accountId) ?? 0) + cents)
  }
  return byAccount
}

/** Every group of the payments that adds up to exactly that amount. */
function groupsAddingTo(payments: CardPayment[], cents: number): CardPayment[][] {
  if (cents === 0) return [[]]
  const [first, ...rest] = payments
  if (!first || cents < 0) return []
  const withFirst = groupsAddingTo(rest, cents - first.cents).map((group) => [first, ...group])
  return [...withFirst, ...groupsAddingTo(rest, cents)]
}

/**
 * The planned payments that amounts gone from checking turn out to be: those
 * that, alone or with payments the bank named, come to one of them exactly.
 * An amount that fits two different sets of cards says nothing. Pure.
 */
export function matchToPlan(
  gone: number[],
  named: CardPayment[],
  planned: CardPayment[],
): CardPayment[] {
  let left = [...named, ...planned].slice(0, MOST_PAYMENTS)
  const matched: CardPayment[] = []
  for (const cents of gone.filter((amount) => amount > 0)) {
    const groups = groupsAddingTo(left, cents)
    const fromPlan = groups.map((group) => group.filter((payment) => planned.includes(payment)))
    const ways = new Set(fromPlan.map((group) => group.map((p) => p.accountId).join()))
    if (ways.size !== 1) continue
    matched.push(...fromPlan[0]!)
    left = left.filter((payment) => !groups[0]!.includes(payment))
  }
  return matched
}

/** Whether a payment made then shows on a card: the same amount, within the days a transfer's two sides take. */
const shows = (listed: CardPayment[], cents: number, date: IsoDate) =>
  listed.some(
    (one) => one.cents === cents && Math.abs(daysBetween(date, one.date)) <= PAIR_WINDOW_DAYS,
  )

/** The last payment each card's bank names that its transactions do not show yet. */
function namedByBank(cards: Account[], listed: CardPayment[], since: IsoDate): CardPayment[] {
  return cards.flatMap(({ id, bankDetails }) => {
    const { lastPaymentCents: cents, lastPaymentDate: date } = bankDetails ?? {}
    if (!cents || !date || date < since) return []
    const onCard = listed.filter((payment) => payment.accountId === id)
    return shows(onCard, cents, date) ? [] : [{ accountId: id, cents, date }]
  })
}

/** Each amount gone from checking for a card, as far as it can tell: payments it lists, then money held unexplained. */
async function goneFromChecking(
  db: Db,
  checking: Account[],
  listed: CardPayment[],
  since: IsoDate,
): Promise<number[]> {
  const { rows } = await db.query<{
    accountId: string
    cents: string
    date: IsoDate
    pending: boolean
    paysCard: boolean
  }>(
    `SELECT account_id AS "accountId", amount_cents AS cents, date, pending,
       coalesce(provider_category_detailed = $3, false) AS "paysCard"
     FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date >= $2 AND amount_cents > 0`,
    [checking.map((account) => account.id), since, CARD_PAYMENT_CODE],
  )
  const out = rows.map((row) => ({ ...row, cents: Number(row.cents) }))
  const payments = out.filter((row) => row.paysCard && !shows(listed, row.cents, row.date))
  const held = checking.map(({ id, balanceCents, availableCents }) => {
    if (balanceCents === null || availableCents === null) return 0
    const pending = out.filter((row) => row.accountId === id && row.pending)
    return balanceCents - availableCents - pending.reduce((sum, row) => sum + row.cents, 0)
  })
  return [...payments.map((row) => row.cents), ...held]
}

/**
 * What each card step of the paycheck plan running now still needs, less the
 * payments the bank named. A step that counts what was sent before the plan
 * was made (playbook/alreadySent.ts) is two payments until that shows: the one
 * sent, and what the plan adds to it.
 */
async function plannedPayments(db: Db, named: CardPayment[], today: IsoDate) {
  const kept = await readCurrentKept(db, today)
  if (!kept) return []
  const sent = new Map(kept.split.debts?.map((debt) => [debt.accountId, debt.sentCents ?? 0]))
  const steps = kept.split.lines.flatMap(({ kind, accountId, amountCents }) =>
    kind === 'debt' && accountId
      ? [{ accountId, amountCents, sentCents: sent.get(accountId) ?? 0 }]
      : [],
  )
  const window = { start: kept.split.plannedOn ?? kept.periodStart, end: kept.nextPayday }
  const listed = await listedPayments(
    db,
    steps.map((step) => step.accountId),
    window,
  )
  const paid = centsByAccount([...listed, ...named.filter((one) => one.date >= window.start)])
  return steps
    .flatMap(({ accountId, amountCents, sentCents }) => {
      const paidCents = paid.get(accountId) ?? 0
      const parts = [sentCents - paidCents, amountCents - Math.max(sentCents, paidCents)]
      return parts.map((cents) => ({ accountId, cents, date: today }))
    })
    .filter((payment) => payment.cents > 0)
}

/** Every card payment on its way as of today, read fresh; see the top of this file. */
export async function paymentsOnTheWay(db: Db, today: IsoDate): Promise<CardPayment[]> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const accounts = await listAccounts(db)
  const cards = accounts.filter((account) => account.type === 'credit')
  const since = addDays(today, -RECENT_DAYS)
  const listed = await listedPayments(
    db,
    cards.map((card) => card.id),
    { start: addDays(since, -PAIR_WINDOW_DAYS), end: addDays(today, PAIR_WINDOW_DAYS) },
  )
  const named = namedByBank(cards, listed, since)
  const planned = await plannedPayments(db, named, today)
  if (planned.length === 0) return named
  const gone = await goneFromChecking(db, accounts.filter(paysBills), listed, since)
  return [...named, ...matchToPlan(gone, named, planned)]
}
