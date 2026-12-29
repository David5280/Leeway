// Bills and subscriptions: what is due when, and whether it has been paid. One
// that ends, like a car loan, is due no more after its last payment.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError, notFound } from '../errors.js'
import { addDays, daysBetween, maxDate, type IsoDate } from '../lib/dates.js'
import { isoDateSchema } from '../lib/schemas.js'
import { convertCadence, type Cadence } from '../lib/periods.js'
import { dueBetween, lastBefore, nextOnOrAfter } from '../lib/schedule.js'
import { patchOf } from '../lib/schemas.js'
import { FINANCINGS } from './billFinancing.js'
import { withMarkedPayment } from './billMarks.js'
import { MATCHED_IN_SQL, PAYMENT, PAYS_BILL } from './billMatchSql.js'
import { paidByShownName } from './billPayments.js'
import { assertCategoryExists } from './categories.js'
import type { RuleAuthor, RuleReads } from './rules.js'

export const BILL_CADENCES = ['week', 'biweek', 'semimonth', 'month', 'quarter', 'year'] as const

export const billInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['bill', 'subscription']).default('bill'),
  /** The usual amount, positive. */
  amountCents: z.number().int().positive(),
  /**
   * What one comes to on average over a year, for a bill that swings with the
   * season, like heating. The amount says what the next one is likely to be;
   * this is what the months ahead count on. Null for a steady bill.
   */
  averageCents: z.number().int().positive().nullable().default(null),
  cadence: z.enum(BILL_CADENCES),
  /** The first due date to track; later ones repeat from it by cadence. */
  anchorDate: isoDateSchema,
  /**
   * Text found in the merchant or description of the transaction that pays
   * it, such as "netflix". Case, digits and punctuation are ignored. Without
   * one, Leeway cannot tell when it was paid.
   */
  matchPattern: z
    .string()
    .trim()
    .max(100)
    // Matching ignores digits and punctuation, so the pattern needs a letter to match anything.
    .regex(/[a-z]/i, 'Use some letters from the merchant name, like "netflix"')
    .nullable()
    .default(null),
  categoryId: z.uuid().nullable().default(null),
  /** Paid automatically, so a late-posting payment is not flagged as overdue. */
  autopay: z.boolean().default(false),
  /** The day the last payment is due, for a bill that ends; null for one that goes on. */
  lastDueOn: isoDateSchema.nullable().default(null),
  /** What it pays off, in the owner's word; null until they say (billFinancing.ts). */
  financing: z.enum(FINANCINGS).nullable().default(null),
})

export const billPatchSchema = patchOf(billInputSchema)

export type BillInput = z.infer<typeof billInputSchema>

/** A stored bill and the last transaction that paid it. */
interface BillRow extends BillInput {
  id: string
  /**
   * What it averaged over its own last year, for one that moves with the
   * season (billYears.ts). Counted on when the owner gave no average.
   */
  learnedAverageCents: number | null
  /**
   * What the pattern is found in: the bank's text, or, for a bill an
   * assistant added or re-patterned, the transaction's shown name.
   */
  reads: RuleReads
  /**
   * The account it is paid from, when known: the one its latest payment came
   * out of, else the one set when it was tracked from a recurring charge.
   */
  accountId: string | null
  /** The day it was first tracked, in UTC. */
  trackedOn: IsoDate
  /** The day the owner said it was paid, for a payment Leeway cannot see (billMarks.ts). */
  markedPaidOn: IsoDate | null
  lastPaidDate: IsoDate | null
  lastPaidCents: number | null
}

/** `on_its_way`: just due on autopay, and its bank has yet to show the payment. */
export type BillStatus = 'paid' | 'on_its_way' | 'overdue' | 'due_soon' | 'upcoming'

export interface Bill extends BillRow {
  /** The next due date not yet covered by a payment. */
  nextDueDate: IsoDate
  daysUntilDue: number
  /** "paid" when the most recent due date was paid and the next is not close yet. */
  status: BillStatus
  /** What it comes to over a year (the average, else the amount), spread over a month. */
  monthlyCents: number
  /** How many payments are left of one that ends, 0 once it has; null for one that goes on. */
  paymentsLeft: number | null
}

/** Bills due within this many days are "due soon". */
const DUE_SOON_DAYS = 7

/**
 * How many days before a due date a payment still counts toward it. Shorter
 * for weekly bills, so one payment never covers two due dates.
 */
const EARLY_DAYS: Record<Cadence, number> = {
  week: 3,
  biweek: 7,
  semimonth: 7,
  month: 10,
  quarter: 10,
  year: 10,
}

/** Whether the bill's latest payment counts toward the due date `due`. */
export function covers(bill: BillRow, due: IsoDate): boolean {
  return bill.lastPaidDate !== null && bill.lastPaidDate >= addDays(due, -EARLY_DAYS[bill.cadence])
}

/** How long a bank can take to show an autopay payment, over a holiday weekend. */
const SHOWS_WITHIN_DAYS = 5

/**
 * Whether an autopay bill's latest due date is so recent that its payment may
 * not show yet. The balance still holds that money, so it is not free to
 * spend. One Leeway has no way to see a payment for is taken as paid.
 */
const mayNotShowYet = (bill: BillRow, due: IsoDate, today: IsoDate): boolean =>
  daysBetween(due, today) <= SHOWS_WITHIN_DAYS &&
  due >= bill.trackedOn &&
  (bill.matchPattern !== null || bill.categoryId !== null)

/**
 * Whether an autopay bill's payment showed for the due date before this one.
 * If so, one that never shows now likely failed, which nobody is there to
 * notice. After a whole cycle unseen it is taken as paid some other way.
 */
const showedLastTime = (bill: BillRow, due: IsoDate): boolean =>
  covers(bill, lastBefore(bill.anchorDate, bill.cadence, due))

/**
 * Whether the most recent past due date still needs paying. An autopay bill
 * is taken as paid once its payment has had time to show (mayNotShowYet),
 * unless the one before it did show (showedLastTime). One with no match
 * pattern stays open until a payment in its category at its amount shows up or
 * the owner marks it paid, so its money is still held back; only due dates
 * from before it was tracked are taken as paid, since Leeway may never have
 * seen them.
 */
function previousIsOpen(bill: BillRow, today: IsoDate): IsoDate | null {
  if (bill.anchorDate >= today) return null
  const previous = lastBefore(bill.anchorDate, bill.cadence, today)
  if (bill.autopay && !mayNotShowYet(bill, previous, today) && !showedLastTime(bill, previous)) {
    return null
  }
  if (!bill.matchPattern && previous < bill.trackedOn) return null
  return covers(bill, previous) ? null : previous
}

/** Whether a due date still owed is late. An autopay payment is only on its way at first. */
export const isOverdue = (bill: Pick<Bill, 'autopay'>, due: IsoDate, today: IsoDate): boolean =>
  daysBetween(due, today) > (bill.autopay ? SHOWS_WITHIN_DAYS : 0)

/** What one comes to over a year: the owner's average, else the one worked out, else its amount. */
const overYearCents = (bill: BillRow) =>
  bill.averageCents ?? bill.learnedAverageCents ?? bill.amountCents

/** How far ahead the latest amount still holds: about a season. */
const SAME_SEASON_DAYS = 90

/**
 * What a payment due on `dueDate` is likely to be. A bill that swings with the
 * season, like heating, stays near its latest amount for a season; past that,
 * its average over a year, or one cold month would be charged all year.
 */
export const dueAmountCents = (bill: BillRow, dueDate: IsoDate, today: IsoDate): number =>
  dueDate <= addDays(today, SAME_SEASON_DAYS) ? bill.amountCents : overYearCents(bill)

/** Where a bill stands today: its next unpaid due date and a status for it. */
export function scheduleOf(bill: BillRow, today: IsoDate): Bill {
  const open = previousIsOpen(bill, today)
  let nextDueDate =
    open ?? nextOnOrAfter(bill.anchorDate, bill.cadence, maxDate(today, bill.anchorDate))
  // A payment made early for the coming due date moves it on to the one after.
  if (!open && covers(bill, nextDueDate)) {
    nextDueDate = nextOnOrAfter(bill.anchorDate, bill.cadence, addDays(nextDueDate, 1))
  }
  const daysUntilDue = daysBetween(today, nextDueDate)
  return {
    ...bill,
    nextDueDate,
    daysUntilDue,
    status: statusOf(bill, today, daysUntilDue),
    monthlyCents: convertCadence(overYearCents(bill), bill.cadence, 'month'),
    paymentsLeft:
      bill.lastDueOn === null ? null : dueBetween(bill, nextDueDate, bill.lastDueOn).length,
  }
}

function statusOf(bill: BillRow, today: IsoDate, daysUntilDue: number): BillStatus {
  if (daysUntilDue < 0) {
    return isOverdue(bill, addDays(today, daysUntilDue), today) ? 'overdue' : 'on_its_way'
  }
  if (daysUntilDue <= DUE_SOON_DAYS) return 'due_soon'
  // The latest due date (today or earlier) was paid, and the next is not close.
  const latestDue = lastBefore(bill.anchorDate, bill.cadence, addDays(today, 1))
  return covers(bill, latestDue) ? 'paid' : 'upcoming'
}

/**
 * Unpaid due dates before `until` (not included), starting with the next one,
 * which may be overdue. This is what still has to come out of the bank by then.
 */
export function dueBefore(bill: Bill, until: IsoDate): IsoDate[] {
  return dueBetween(bill, bill.nextDueDate, addDays(until, -1))
}

const SELECT = `
  SELECT b.id, b.name, b.kind, b.amount_cents AS "amountCents",
    b.average_cents AS "averageCents",
    b.learned_average_cents AS "learnedAverageCents", b.cadence,
    b.anchor_date AS "anchorDate", b.match_pattern AS "matchPattern",
    b.category_id AS "categoryId", b.autopay, b.reads,
    b.last_due_on AS "lastDueOn", b.financing,
    coalesce(paid.account_id, b.account_id) AS "accountId",
    to_char(b.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "trackedOn",
    b.marked_paid_on AS "markedPaidOn",
    paid.date AS "lastPaidDate", paid.amount_cents AS "lastPaidCents"
  FROM bills b
  -- The newest payment that pays it (billPayments.ts): its pattern in the
  -- bank's text, or its category at its exact amount. The bill follows the
  -- account it came out of, as a moved bill does. Bills that read shown
  -- names are matched afterwards (paidByShownName).
  LEFT JOIN LATERAL (
    SELECT t.date, t.amount_cents, t.account_id FROM transactions t JOIN accounts a ON a.id = t.account_id
    WHERE ${MATCHED_IN_SQL} AND ${PAYMENT} AND t.date <= $1 AND ${PAYS_BILL}
    ORDER BY t.date DESC LIMIT 1
  ) paid ON true`

/** Bills as stored, each with the last payment found for it. */
async function loadBills(db: Db, today: IsoDate, id?: string): Promise<BillRow[]> {
  const { rows } = id
    ? await db.query<BillRow>(`${SELECT} WHERE b.id = $2`, [today, id])
    : await db.query<BillRow>(SELECT, [today])
  const matched = await paidByShownName(db, rows, today)
  return matched.map(withMarkedPayment)
}

/**
 * Every bill, soonest due first, with the ones that have had their last
 * payment. For looking back: a pay period that paid the last one still paid it.
 */
export async function listEveryBill(db: Db, today: IsoDate): Promise<Bill[]> {
  const rows = await loadBills(db, today)
  return rows
    .map((row) => scheduleOf(row, today))
    .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name))
}

/** Whether a bill has had its last payment. */
export const hasEnded = ({ paymentsLeft }: Pick<Bill, 'paymentsLeft'>): boolean =>
  paymentsLeft === 0

/** The bills still to pay, soonest due first. */
export async function listBills(db: Db, today: IsoDate): Promise<Bill[]> {
  return (await listEveryBill(db, today)).filter((bill) => !hasEnded(bill))
}

export async function getBill(db: Db, id: string, today: IsoDate): Promise<Bill> {
  const [row] = await loadBills(db, today, id)
  if (!row) throw notFound('Bill')
  return scheduleOf(row, today)
}

/** Refuses a last payment due before the first one. */
function assertEndsAfterStart({ anchorDate, lastDueOn }: BillInput): void {
  if (lastDueOn !== null && lastDueOn < anchorDate) {
    throw new AppError('invalid_input', "The last payment can't be before the next one due.")
  }
}

/**
 * Adds a bill. One an assistant adds reads shown names, since the pattern is
 * its own choice and it may not find out what the bank's text holds. A bill
 * tracked from a recurring charge also keeps the account it is paid from.
 */
export async function createBill(
  db: Db,
  input: BillInput,
  today: IsoDate,
  { byAssistant = false }: RuleAuthor = {},
  {
    accountId = null,
    amountVaries = false,
  }: { accountId?: string | null; amountVaries?: boolean } = {},
): Promise<Bill> {
  assertEndsAfterStart(input)
  if (input.categoryId) await assertCategoryExists(db, input.categoryId)
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO bills (name, kind, amount_cents, cadence, anchor_date, match_pattern, category_id,
       autopay, reads, account_id, amount_varies, last_due_on, average_cents, financing)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [
      input.name,
      input.kind,
      input.amountCents,
      input.cadence,
      input.anchorDate,
      input.matchPattern,
      input.categoryId,
      input.autopay,
      byAssistant ? 'shown_name' : 'bank_text',
      accountId,
      amountVaries,
      input.lastDueOn,
      input.averageCents,
      input.financing,
    ],
  )
  return getBill(db, rows[0]!.id, today)
}

/**
 * What a bill reads once changed. An assistant that changes its pattern makes
 * it read the shown name; one that changes anything else leaves the owner's
 * bill reading what it did.
 */
function readsAfter(
  bill: BillRow,
  patch: Partial<BillInput>,
  { byAssistant }: RuleAuthor,
): RuleReads {
  const repatterned = patch.matchPattern !== undefined && patch.matchPattern !== bill.matchPattern
  return byAssistant && repatterned ? 'shown_name' : bill.reads
}

/**
 * Changes a bill. A new amount is recorded as set by the owner (amount_set_at),
 * so following a varying bill's cycles leaves it alone until a cycle posts
 * after it. Resending the same amount, as a form saving other fields does,
 * is no new figure: it records nothing and writes no amount, so a new usual
 * amount settled between the read and this write (billChangeSource.ts)
 * is not put back. A new pattern or cadence finds other payments, so the
 * average worked out from the old ones goes.
 */
export async function updateBill(
  db: Db,
  id: string,
  patch: z.infer<typeof billPatchSchema>,
  { today, now }: { today: IsoDate; now: Date },
  author: RuleAuthor = {},
): Promise<Bill> {
  const current = await getBill(db, id, today)
  if (patch.categoryId) await assertCategoryExists(db, patch.categoryId)
  const next = { ...current, ...patch, reads: readsAfter(current, patch, author) }
  assertEndsAfterStart(next)
  const amountSet = next.amountCents !== current.amountCents
  await db.query(
    `UPDATE bills SET name = $2, kind = $3,
       amount_cents = CASE WHEN $11::boolean THEN $4 ELSE amount_cents END,
       cadence = $5, anchor_date = $6, match_pattern = $7, category_id = $8, autopay = $9,
       reads = $10, last_due_on = $13, average_cents = $14, financing = $15,
       learned_average_cents = CASE WHEN cadence = $5 AND match_pattern IS NOT DISTINCT FROM $7
         THEN learned_average_cents END,
       amount_set_at = CASE WHEN $11::boolean THEN $12::timestamptz ELSE amount_set_at END
     WHERE id = $1`,
    [
      id,
      next.name,
      next.kind,
      next.amountCents,
      next.cadence,
      next.anchorDate,
      next.matchPattern,
      next.categoryId,
      next.autopay,
      next.reads,
      amountSet,
      now,
      next.lastDueOn,
      next.averageCents,
      next.financing,
    ],
  )
  return getBill(db, id, today)
}

export async function deleteBill(db: Db, id: string): Promise<void> {
  const { rowCount } = await db.query('DELETE FROM bills WHERE id = $1', [id])
  if (!rowCount) throw notFound('Bill')
}

/** The categories tracked bills (not subscriptions) are filed under. */
export async function billCategoryIds(db: Db): Promise<Set<string>> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT DISTINCT category_id AS id FROM bills WHERE kind = 'bill' AND category_id IS NOT NULL`,
  )
  return new Set(rows.map((row) => row.id))
}
