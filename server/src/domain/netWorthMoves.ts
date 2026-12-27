// What moved net worth: the market, or the owner. One figure for a year hides
// which: investments can grow by more than the cards did, and read as getting
// ahead. So the change is taken apart by kind of account, and what the market
// did is told from what was put in. Investments have no past before their
// first recorded balance, so it starts there, or a year ago when that is later.

import type { Db } from '../db/pool.js'
import { addDays, daysBetween, type IsoDate } from '../lib/dates.js'
import { sum } from '../lib/money.js'
import { LIABILITY_TYPES, type AccountType } from './accounts.js'
import { PUT_IN_KINDS } from './investments/summary.js'
import { countedBalances, postedMovements, type BalanceSnapshot } from './netWorth.js'
import { rebuildBalances } from './netWorthRebuild.js'

const MOST_DAYS = 365
/** Over fewer days than this the market is only noise. */
const LEAST_DAYS = 14

export interface WorthMoves {
  since: IsoDate
  beforeCents: number
  nowCents: number
  /** What investments grew by, dividends included, beyond what was put in. */
  marketCents: number
  /** Put into investments, less what was taken out. */
  addedCents: number
  cashCents: number
  /** Below 0 when more is owed than before. */
  owedCents: number
  /** A home, a car and anything else kept by hand. */
  otherCents: number
  /** Some investments do not share what is put in, so marketCents may hold some of it. */
  unseenDeposits: boolean
}

/** Each account's balance at the end of a day: the latest one on or before it. */
function balancesOn(snapshots: BalanceSnapshot[], day: IsoDate): Map<string, number> {
  const upTo = snapshots.filter((one) => one.day <= day)
  upTo.sort((a, b) => a.day.localeCompare(b.day))
  return new Map(upTo.map((one) => [one.accountId, one.balanceCents]))
}

/** Money put in or taken out, and money or shares moved here from another company. */
const CROSSING_KINDS = [...PUT_IN_KINDS, 'transfer']

/**
 * What was put into these accounts after a day, and whether any of it can be
 * unseen: an account that lists no holdings lists no deposits either, and
 * shares moved in can arrive with no amount.
 */
async function putInto(db: Db, accountIds: string[], after: IsoDate, today: IsoDate) {
  const { rows } = await db.query<{ amountCents: number; unseen: boolean }>(
    `SELECT COALESCE(sum(t.amount_cents), 0)::bigint AS "amountCents",
       COALESCE(bool_or(t.amount_cents = 0), false)
         OR NOT EXISTS (SELECT 1 FROM account_holdings h WHERE h.account_id = a.id) AS unseen
     FROM accounts a LEFT JOIN investment_transactions t
       ON t.account_id = a.id AND t.kind = ANY($2) AND t.date > $3 AND t.date <= $4
     WHERE a.id = ANY($1::uuid[]) GROUP BY a.id`,
    [accountIds, CROSSING_KINDS, after, today],
  )
  return {
    // Money in is negative there, as cash that arrives.
    addedCents: 0 - sum(rows.map((row) => row.amountCents)),
    unseenDeposits: rows.some((row) => row.unseen),
  }
}

/** Null without investments, or while they have been seen for too few days. */
export async function readWorthMoves(db: Db, today: IsoDate): Promise<WorthMoves | null> {
  const { accounts, recorded } = await countedBalances(db, today)
  const invested = accounts.filter((account) => account.type === 'investment')
  const investedIds = invested.map((account) => account.id)
  const seen = recorded.filter((one) => investedIds.includes(one.accountId)).map((one) => one.day)
  if (seen.length === 0) return null
  const since = [seen.sort()[0]!, addDays(today, -MOST_DAYS)].sort()[1]!
  if (daysBetween(since, today) < LEAST_DAYS) return null

  const movements = await postedMovements(db, accounts, today)
  const { snapshots } = rebuildBalances(accounts, recorded, movements, since)
  const before = balancesOn([...recorded, ...snapshots], since)
  /** What accounts of these types did to net worth, and what they came to. */
  const heldIn = (types: readonly AccountType[]) => {
    const ones = accounts.filter((one) => types.includes(one.type) && one.balanceCents !== null)
    const now = sum(ones.map((one) => one.balanceCents!))
    const then = sum(ones.map((one) => before.get(one.id) ?? one.balanceCents!))
    return { now, change: now - then }
  }
  const investments = heldIn(['investment'])
  const cash = heldIn(['depository'])
  const owed = heldIn(LIABILITY_TYPES)
  const other = heldIn(['property', 'other'])
  const { addedCents, unseenDeposits } = await putInto(db, investedIds, since, today)
  const nowCents = investments.now + cash.now + other.now - owed.now
  const changeCents = investments.change + cash.change + other.change - owed.change
  return {
    since,
    beforeCents: nowCents - changeCents,
    nowCents,
    marketCents: investments.change - addedCents,
    addedCents,
    cashCents: cash.change,
    // A debt that shrank leaves the owner worth more.
    owedCents: 0 - owed.change,
    otherCents: other.change,
    unseenDeposits,
  }
}
