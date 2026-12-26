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

import type { Db } from '../db/pool.js'
import { addDays } from '../lib/dates.js'
import { paysBills } from './accountKinds.js'
import { listAccounts } from './accounts.js'
import { MATCHED_IN_SQL, PAYS_BILL } from './billMatchSql.js'
import { rangeParams, WHOLE_IN_RANGES_SQL, type DateRange } from './categoryTotals.js'
import { loadEveryAccountPairs, paysCard } from './everyAccountPairs.js'
import { savingsTransferDestination } from './savings/contributions.js'
import { transferHint, type PairCandidate } from './transferPairs.js'

/** The line pays a tracked bill, one not filed as moved itself: those are in no month's bills (profile/income.ts). */
const PAYS_COUNTED_BILL = `EXISTS (
  SELECT 1 FROM bills b LEFT JOIN categories bc ON bc.id = b.category_id
  WHERE bc.kind IS DISTINCT FROM 'transfer' AND ${MATCHED_IN_SQL} AND ${PAYS_BILL}
)`

type Moved = Omit<PairCandidate, 'accountId'>

/** Whether a line filed as moved counts here: money out always, money in only when the bank says it is a transfer. */
function counts(line: Moved): boolean {
  if (savingsTransferDestination(line.providerCategoryDetailed) || paysCard(line)) return false
  return line.amountCents > 0 || transferHint(line) === 'transfer'
}

/** What went out of checking to accounts Leeway cannot see in these ranges, oldest first, never below 0. */
export async function readSentAway(db: Db, ranges: DateRange[]): Promise<number> {
  // One at a time: db may be a transaction's client, which runs one query at once.
  const checking = (await listAccounts(db)).filter(paysBills).map((account) => account.id)
  const { rows } = await db.query<Moved>(
    `SELECT t.id, t.date, t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed", a.type AS "accountType"
     ${WHOLE_IN_RANGES_SQL} AND c.kind = 'transfer' AND NOT ${PAYS_COUNTED_BILL}`,
    rangeParams(ranges, false, checking),
  )
  const pairs = await loadEveryAccountPairs(db, ranges[0]!.start, addDays(ranges.at(-1)!.end, -1))
  const away = rows.filter((line) => !pairs.has(line.id) && counts(line))
  return Math.max(
    0,
    away.reduce((sum, line) => sum + line.amountCents, 0),
  )
}
