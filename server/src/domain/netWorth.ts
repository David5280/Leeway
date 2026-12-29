// Net worth: what the owner has minus what they owe, now and over time. A
// balance on the other side of zero counts on the other side: an overpaid
// credit card (the bank owes the owner) is something owned, and an overdrawn
// account is something owed, so neither total ever reads as a negative. A
// home or vehicle owned with someone else counts only the owner's share, and
// so does the loan tied to it (ownedShare.ts), today and in the history. Money
// between two accounts counts where it has landed (moneyLeaving.ts).

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { yourShare } from './accountSharing.js'
import { LIABILITY_TYPES } from './accounts.js'
import { readMoneyLeaving } from './moneyLeaving.js'
import { OWNED_PERCENT_COLUMN, OWNED_PERCENT_JOIN } from './ownedShare.js'
import {
  historyStart,
  MOVED_BALANCE_SQL,
  rebuildable,
  rebuildBalances,
  type PostedMovement,
  type RebuildAccount,
} from './netWorthRebuild.js'

export interface BalanceSnapshot {
  accountId: string
  day: IsoDate
  balanceCents: number
}

export interface NetWorthPoint {
  date: IsoDate
  /** What was owned that day, less what was owed. */
  netWorthCents: number
  assetsCents: number
  /** What was owed that day, on credit cards, loans and any overdrawn account; never negative. */
  liabilitiesCents: number
}

export interface NetWorth {
  assetsCents: number
  /** What is owed on credit cards, loans and any overdrawn account; never negative. */
  liabilitiesCents: number
  netWorthCents: number
  /** One point per day a balance changed, oldest first. */
  history: NetWorthPoint[]
  /** The first day history can reach, or null before any balance is known. */
  historyStart: IsoDate | null
  /** Points before this day are estimated (see netWorthRebuild.ts); null when none are. */
  estimatedBefore: IsoDate | null
}

/** What is owned and what is owed, each never below zero. */
interface Totals {
  assetsCents: number
  liabilitiesCents: number
}

/** Adds one balance to what is owned or owed, by which side of zero it is on. */
function tally(totals: Totals, owedAccount: boolean, balanceCents: number): void {
  // A debt account shows what is owed as positive; anything else shows what is held.
  const held = owedAccount ? -balanceCents : balanceCents
  if (held >= 0) totals.assetsCents += held
  else totals.liabilitiesCents -= held
}

/**
 * Net worth on each day in the range that some balance was recorded. An
 * account keeps its last known balance until a newer one arrives, so the
 * range starts with balances recorded before it, if there are any.
 */
export function netWorthSeries(
  snapshots: BalanceSnapshot[],
  liabilities: Set<string>,
  from: IsoDate,
  to: IsoDate,
): NetWorthPoint[] {
  const latest = new Map<string, number>()
  const pointOn = (date: IsoDate): NetWorthPoint => {
    const totals = { assetsCents: 0, liabilitiesCents: 0 }
    for (const [id, cents] of latest) tally(totals, liabilities.has(id), cents)
    return { date, netWorthCents: totals.assetsCents - totals.liabilitiesCents, ...totals }
  }
  const sorted = [...snapshots].sort((a, b) => a.day.localeCompare(b.day))
  const points: NetWorthPoint[] = []
  for (const snapshot of sorted) {
    if (snapshot.day > to) break
    if (snapshot.day >= from && points.length === 0 && latest.size > 0) points.push(pointOn(from))
    latest.set(snapshot.accountId, snapshot.balanceCents)
    if (snapshot.day < from) continue
    // Several accounts change on one day: keep a single point for it.
    if (points.at(-1)?.date === snapshot.day) points.pop()
    points.push(pointOn(snapshot.day))
  }
  if (points.length === 0 && latest.size > 0) points.push(pointOn(from))
  return points
}

/** A counted account, holding what the owner's share of it comes to now. */
export interface CountedAccount extends RebuildAccount {
  /** Null while no balance is known. */
  balanceCents: number | null
}

/**
 * The accounts net worth counts, and every balance recorded for them up to
 * today, each at the owner's share. Only a home, a vehicle and the loan tied
 * to it are ever shared, and none of those is walked back through its
 * transactions, so a rebuild from these is right too. An account money is
 * leaving counts without it, as today's balance.
 */
export async function countedBalances(
  db: Db,
  today: IsoDate,
): Promise<{ accounts: CountedAccount[]; recorded: BalanceSnapshot[] }> {
  const { rows } = await db.query<CountedAccount & { ownedPercent: number }>(
    `SELECT a.id, a.type, a.balance_cents AS "balanceCents", a.connection_id IS NOT NULL AS banked,
       ${OWNED_PERCENT_COLUMN} AS "ownedPercent"
     FROM accounts a ${OWNED_PERCENT_JOIN} WHERE NOT a.hidden AND a.unshared_at IS NULL`,
  )
  const { rows: real } = await db.query<BalanceSnapshot>(
    `SELECT h.account_id AS "accountId", h.day, h.balance_cents AS "balanceCents"
     FROM balance_history h JOIN accounts a ON a.id = h.account_id
     WHERE NOT a.hidden AND a.unshared_at IS NULL AND h.day <= $1`,
    [today],
  )
  const percents = new Map(rows.map((a) => [a.id, a.ownedPercent]))
  const leaving = await readMoneyLeaving(db, today)
  const accounts = rows.map(({ ownedPercent, balanceCents, ...account }) => ({
    ...account,
    balanceCents:
      balanceCents === null
        ? null
        : yourShare(balanceCents - (leaving.get(account.id) ?? 0), ownedPercent),
  }))
  // Last, so it stands in for a balance recorded earlier today.
  const withoutLeaving = accounts
    .filter(({ id }) => leaving.has(id))
    .map(({ id, balanceCents }) => ({ accountId: id, day: today, balanceCents: balanceCents! }))
  return {
    accounts,
    recorded: [
      ...real.map((one) => ({
        ...one,
        balanceCents: yourShare(one.balanceCents, percents.get(one.accountId) ?? 100),
      })),
      ...withoutLeaving,
    ],
  }
}

/**
 * Current net worth from counted accounts, and its history over the last
 * `days`. Hidden accounts and ones the bank no longer shares are left out:
 * nothing keeps the balance of an unshared one current (unshared.ts).
 *
 * With `estimate`, history reaches back before balances were first recorded
 * (netWorthRebuild.ts), for a chart over a range. Without it, history is
 * recorded balances only, for a change stated as a plain fact (the check-in,
 * the home screen widget).
 */
export async function getNetWorth(
  db: Db,
  today: IsoDate,
  days: number,
  { estimate = false }: { estimate?: boolean } = {},
): Promise<NetWorth> {
  const { accounts, recorded } = await countedBalances(db, today)
  const liabilities = new Set(
    accounts.filter((a) => LIABILITY_TYPES.includes(a.type)).map((a) => a.id),
  )
  const totals = { assetsCents: 0, liabilitiesCents: 0 }
  for (const account of accounts) {
    if (account.balanceCents !== null)
      tally(totals, liabilities.has(account.id), account.balanceCents)
  }
  const { assetsCents, liabilitiesCents } = totals

  const movements = estimate ? await postedMovements(db, accounts, today) : []
  const start = historyStart(recorded, movements)
  const from = addDays(today, -days)
  const rebuilt = estimate
    ? rebuildBalances(accounts, recorded, movements, start !== null && start > from ? start : from)
    : { snapshots: [], estimatedBefore: null }
  const history = netWorthSeries([...recorded, ...rebuilt.snapshots], liabilities, from, today)
  return {
    assetsCents,
    liabilitiesCents,
    netWorthCents: assetsCents - liabilitiesCents,
    history,
    historyStart: start,
    // Only when the history shown reaches into the estimate.
    estimatedBefore:
      rebuilt.estimatedBefore !== null && (history[0]?.date ?? today) < rebuilt.estimatedBefore
        ? rebuilt.estimatedBefore
        : null,
  }
}

/** Posted transactions on the accounts whose past balances they can rebuild, up to today. */
export async function postedMovements(
  db: Db,
  accounts: RebuildAccount[],
  today: IsoDate,
): Promise<PostedMovement[]> {
  const ids = accounts.filter(rebuildable).map((account) => account.id)
  const { rows } = await db.query<PostedMovement>(
    `SELECT account_id AS "accountId", date, amount_cents AS "amountCents" FROM transactions
     WHERE account_id = ANY($1::uuid[]) AND date <= $2 AND ${MOVED_BALANCE_SQL}`,
    [ids, today],
  )
  return rows
}
