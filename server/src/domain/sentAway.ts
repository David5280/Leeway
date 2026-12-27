// Money that left checking for somewhere Leeway cannot see: filed as moved
// between the owner's accounts, so it is no spending, but with no other side in
// any account Leeway knows. It may well be saved, or spent from a card that is
// not linked. Either way it is not in checking for the plan to use, so a usual
// month counts it on its own (horizon/usualPace.ts).
//
// Net of what the bank says came back the same way, so money moved there and
// back never adds up. Left out, as each is counted elsewhere:
// - a transfer the bank labels as savings or investing (contributions.ts);
// - a payment to a card, which only files as moved when the card is linked;
// - a payment of a tracked bill that the usual month counts as a bill.
//
// Once it stops it is in no month to come: what it paid for is a cost of its
// own as soon as it leaves an account Leeway does see. The owner can say it
// stopped, and one that has been quiet far longer than usual says so itself.
// Another transfer after either starts the count again.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { median } from '../lib/money.js'
import { paysBills } from './accountKinds.js'
import { listAccounts } from './accounts.js'
import { MATCHED_IN_SQL, PAYS_BILL } from './billMatchSql.js'
import { rangeParams, WHOLE_IN_RANGES_SQL, type DateRange } from './categoryTotals.js'
import { shownNamePayments } from './billPayments.js'
import { loadEveryAccountPairs, paysCard } from './everyAccountPairs.js'
import { savingsTransferDestination } from './savings/contributions.js'
import { transferHint, type PairCandidate } from './transferPairs.js'

/** The line pays a tracked bill SQL finds payments for, one not filed as moved itself: those are in no month's bills (profile/income.ts). */
const PAYS_COUNTED_BILL = `EXISTS (
  SELECT 1 FROM bills b LEFT JOIN categories bc ON bc.id = b.category_id
  WHERE bc.kind IS DISTINCT FROM 'transfer' AND ${MATCHED_IN_SQL} AND ${PAYS_BILL}
)`

type Moved = Omit<PairCandidate, 'accountId'>

export interface SentAway {
  /** What went out in the usual days and still counts, less what came back; never below 0. */
  cents: number
  /** The latest time any went out, and how Leeway knows it stopped; null with none to speak of. */
  last: { on: IsoDate; stopped: 'said' | 'quiet' | null } | null
}

/** Quiet this many times its usual gap is stopped... */
const QUIET_GAPS = 2
/** ...but never before this many days, so a busy week does not make a slow month look like the end. */
const QUIET_LEAST_DAYS = 35

/** Whether money that went out on these days, oldest first, has plainly stopped. One time shows no habit to break. Pure. */
export function wentQuiet(days: IsoDate[], today: IsoDate): boolean {
  const gaps = days.slice(1).map((day, i) => daysBetween(days[i]!, day))
  if (gaps.length === 0) return false
  const quiet = daysBetween(days.at(-1)!, today)
  return quiet > Math.max(QUIET_LEAST_DAYS, QUIET_GAPS * median(gaps))
}

/** Whether a line filed as moved counts here: money out always, money in only when the bank says it is a transfer. */
function counts(line: Moved): boolean {
  if (savingsTransferDestination(line.providerCategoryDetailed) || paysCard(line)) return false
  return line.amountCents > 0 || transferHint(line) === 'transfer'
}

/** Every line from the first of the usual days to today, oldest first, that moved money out of sight or back. */
async function readMoved(db: Db, ranges: DateRange[], today: IsoDate): Promise<Moved[]> {
  const start = ranges[0]!.start
  // One at a time: db may be a transaction's client, which runs one query at once.
  const checking = (await listAccounts(db)).filter(paysBills).map((account) => account.id)
  const { rows } = await db.query<Moved>(
    `SELECT t.id, t.date, t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed", a.type AS "accountType"
     ${WHOLE_IN_RANGES_SQL} AND c.kind = 'transfer' AND NOT ${PAYS_COUNTED_BILL}
     ORDER BY t.date`,
    rangeParams([{ start, end: addDays(today, 1) }], false, checking),
  )
  const pairs = await loadEveryAccountPairs(db, start, today)
  const paysByName = await shownNamePayments(db)
  const paysCountedBill = (line: Moved) =>
    line.amountCents > 0 && paysByName(line).some((bill) => !bill.moved)
  return rows.filter((line) => !pairs.has(line.id) && counts(line) && !paysCountedBill(line))
}

/**
 * What a usual month's days sent out of checking to accounts Leeway cannot
 * see. Lines up to the day the owner said it had stopped (`stoppedOn`) are
 * left out, and all of them once it went quiet. The days since the usual ones,
 * a holiday season among them, only show whether it still goes on.
 */
export async function readSentAway(
  db: Db,
  ranges: DateRange[],
  today: IsoDate,
  stoppedOn: IsoDate | null,
): Promise<SentAway> {
  const moved = await readMoved(db, ranges, today)
  const days = [...new Set(moved.filter((line) => line.amountCents > 0).map((line) => line.date))]
  const on = days.at(-1)
  if (!on) return { cents: 0, last: null }
  if (stoppedOn !== null && on <= stoppedOn) return { cents: 0, last: { on, stopped: 'said' } }
  if (wentQuiet(days, today)) return { cents: 0, last: { on, stopped: 'quiet' } }
  const cents = moved
    .filter(({ date }) => stoppedOn === null || date > stoppedOn)
    .filter(({ date }) => ranges.some(({ start, end }) => start <= date && date < end))
    .reduce((sum, line) => sum + line.amountCents, 0)
  return { cents: Math.max(0, cents), last: { on, stopped: null } }
}
