// Yearly charges about to come back: a membership, a policy, a registration
// the owner has not planned for (sinkingFunds/suggest.ts), told while there is
// still time to put money aside or cancel, with what it cost last time and the
// year before. A card's yearly fee comes with the credits the card gave back.

import type { Db } from '../../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../../lib/dates.js'
import { isYearlyFee, readCardYearFees } from '../cardYearFees.js'
import { countedSql } from '../counted.js'
import { merchantKey } from '../merchantKey.js'
import type { StoredTransaction } from '../recurring.js'
import { unplannedRenewals } from '../sinkingFunds/suggest.js'

/** How many days before a yearly charge is likely due it is told. */
export const RENEWAL_NOTICE_DAYS = 30

/** The charge a year before another was this many days earlier: about a year, give or take. */
const YEAR_BEFORE = { least: 335, most: 395 }

/** A charge as the year before is read: which one, and what it cost. */
export interface EarlierCharge {
  id: string
  amountCents: number
}

/** A yearly charge likely due again soon. */
export interface DueRenewal {
  /** Last time's charge. */
  charge: StoredTransaction
  /** About when it is due again: the same day, a year on. */
  dueDate: IsoDate
  /** The charge a year before last time's, or null when none is stored. */
  before: EarlierCharge | null
  /** For a card's yearly fee, the credits the card has given back since; null for any other charge. */
  creditsCents: number | null
}

/**
 * The same merchant's charge a year before this one, or null when there is
 * none or more than one, which says nothing of a yearly price. Read on its
 * own, as it is older than the history detection reads (recurring.ts).
 */
async function yearBefore(db: Db, charge: StoredTransaction): Promise<EarlierCharge | null> {
  const { rows } = await db.query<EarlierCharge>(
    `SELECT t.id, t.amount_cents AS "amountCents"
     FROM transactions t
     JOIN accounts a ON a.id = t.account_id
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE merchant_key(coalesce(t.merchant_name, t.name)) = $1
       AND t.date BETWEEN $2 AND $3 AND t.amount_cents > 0
       AND NOT t.pending AND NOT t.excluded AND NOT a.hidden AND ${countedSql()}
     LIMIT 2`,
    [
      merchantKey(charge),
      addDays(charge.date, -YEAR_BEFORE.most),
      addDays(charge.date, -YEAR_BEFORE.least),
    ],
  )
  return rows.length === 1 ? rows[0]! : null
}

/** What the card gave back since this charge, when it is that card's yearly fee; null for any other. */
async function creditsSince(
  db: Db,
  today: IsoDate,
  { name, accountId }: StoredTransaction,
): Promise<number | null> {
  if (!isYearlyFee(name)) return null
  const cards = await readCardYearFees(db, today)
  return cards.find((card) => card.accountId === accountId)?.creditsCents ?? null
}

/** The yearly charges likely due within RENEWAL_NOTICE_DAYS, soonest first. */
export async function renewalsDue(
  db: Db,
  today: IsoDate,
  history: StoredTransaction[],
): Promise<DueRenewal[]> {
  const soon = (await unplannedRenewals(db, today, history))
    .filter(({ fund }) => daysBetween(today, fund.dueDate) <= RENEWAL_NOTICE_DAYS)
    .sort((a, b) => a.fund.dueDate.localeCompare(b.fund.dueDate))
  return Promise.all(
    soon.map(async ({ charge, fund }) => ({
      charge,
      dueDate: fund.dueDate,
      before: await yearBefore(db, charge),
      creditsCents: await creditsSince(db, today, charge),
    })),
  )
}
