// One account's balance over time: each day it changed, back through its
// transactions to before Leeway first saw it where those can say
// (netWorthRebuild.ts). An account that moves without transactions, such as an
// investment or a loan, starts at its first recorded balance instead, since
// anything earlier would be made up.

import type { Db } from '../db/pool.js'
import { AppError } from '../errors.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { postedMovements, type BalanceSnapshot } from './netWorth.js'
import {
  historyStart,
  rebuildable,
  rebuildBalances,
  type RebuildAccount,
} from './netWorthRebuild.js'

export interface BalanceOn {
  date: IsoDate
  /** What it held, or for a card or loan what was owed, at the end of the day. */
  balanceCents: number
}

export interface AccountHistory {
  accountId: string
  /** One point per day the balance changed, oldest first; empty while none is known. */
  points: BalanceOn[]
  /** Points before this day are estimates; null when none are. */
  estimatedBefore: IsoDate | null
}

/** The last balance of each day from `from` on, opening with the one already held then. */
function pointsFrom(snapshots: BalanceSnapshot[], from: IsoDate): BalanceOn[] {
  const byDay = new Map<IsoDate, number>()
  const sorted = [...snapshots].sort((a, b) => a.day.localeCompare(b.day))
  for (const { day, balanceCents } of sorted) byDay.set(day < from ? from : day, balanceCents)
  return [...byDay].map(([date, balanceCents]) => ({ date, balanceCents }))
}

/** The balance of one account over the last `days`. */
export async function getAccountHistory(
  db: Db,
  today: IsoDate,
  accountId: string,
  days: number,
): Promise<AccountHistory> {
  const { rows: accounts } = await db.query<RebuildAccount>(
    `SELECT id, type, connection_id IS NOT NULL AS banked FROM accounts WHERE id = $1`,
    [accountId],
  )
  const account = accounts[0]
  if (!account) throw new AppError('not_found', 'Account not found')
  const { rows: real } = await db.query<BalanceSnapshot>(
    `SELECT account_id AS "accountId", day, balance_cents AS "balanceCents"
     FROM balance_history WHERE account_id = $1 AND day <= $2`,
    [accountId, today],
  )
  const from = addDays(today, -days)
  if (real.length === 0 || !rebuildable(account)) {
    return { accountId, points: pointsFrom(real, from), estimatedBefore: null }
  }
  const movements = await postedMovements(db, accounts, today)
  const start = historyStart(real, movements)!
  const rebuilt = rebuildBalances(accounts, real, movements, start > from ? start : from)
  return {
    accountId,
    points: pointsFrom([...rebuilt.snapshots, ...real], from),
    estimatedBefore: rebuilt.estimatedBefore,
  }
}
