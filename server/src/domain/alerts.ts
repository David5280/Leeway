// Account alerts from stored data: loads balances and recent charges, then
// lets accountAlerts.ts decide what is worth flagging, and adds the bills
// whose latest charge cost more or less than usual (billChanges.ts) and the
// money leaks: charges made twice and prices gone up, with the yearly
// charges about to come back (leaks/).

import type { Db } from '../db/pool.js'
import { addDays, type IsoDate } from '../lib/dates.js'
import { formatCents } from '../lib/money.js'
import { shortDate } from '../lib/words.js'
import {
  accountAlerts,
  alertCountsLine,
  countAlerts,
  FEE_DAYS,
  type AccountAlert,
  type FeeCandidate,
} from './accountAlerts.js'
import { isShared } from './accountSharing.js'
import { listAccounts, type Account } from './accounts.js'
import { billChangeAlerts, listBillChanges } from './billChangeSource.js'
import { withoutDoublePaid } from './leaks/doublePaidBills.js'
import { leakAlerts, listLeaks, type LeakReader } from './leaks/leakSource.js'
import { nextMonthlyFees, OTHER_FEES, type MonthlyFeeLine, type NextFee } from './monthlyFees.js'
import type { Settings } from './settings.js'

/**
 * Charges in the last FEE_DAYS days, today included, on any account. Every
 * charge is read, not only likely fees, because telling a fee apart (NSF but
 * not TRANSFER) needs word boundaries that are clearer in code than in SQL.
 * A month of charges is a few hundred rows at most.
 */
export async function recentCharges(db: Db, today: IsoDate): Promise<FeeCandidate[]> {
  const { rows } = await db.query<FeeCandidate>(
    `SELECT account_id AS "accountId", date, name, merchant_name AS "merchantName",
       amount_cents AS "amountCents", provider_category_detailed AS "categoryDetailed"
     FROM transactions
     WHERE date > $1 AND date <= $2 AND amount_cents > 0
     ORDER BY date`,
    [addDays(today, -FEE_DAYS), today],
  )
  return rows
}

/** Far enough back to hold the last monthly charge, and late enough to miss one that stopped. */
const MONTHLY_FEE_DAYS = 45

/** The next monthly charge each account is likely to get for being open. */
export async function readNextFees(db: Db, today: IsoDate): Promise<ReadonlyMap<string, NextFee>> {
  const { rows } = await db.query<MonthlyFeeLine>(
    `SELECT account_id AS "accountId", date, name, amount_cents AS "amountCents",
       provider_category_detailed AS code
     FROM transactions
     WHERE date > $1 AND date <= $2 AND provider_category_detailed = $3
     ORDER BY date`,
    [addDays(today, -MONTHLY_FEE_DAYS), today, OTHER_FEES],
  )
  return nextMonthlyFees(rows, today)
}

/** What listAlerts reads beyond balances and fees, and how a bill paid twice is told. */
export interface AlertReads {
  /** Whether to read bills' changes. */
  bills?: boolean
  /** Whether to read leaks, or a LeakReader that shares one read between lists. */
  leaks?: boolean | LeakReader
  /** Whether a bill paid twice is told as a charge made twice (doublePaidBills.ts). */
  doublesTold?: boolean
}

/**
 * The alerts for these accounts, or for every account when none are given.
 * Hidden accounts are included: they stay out of budget totals, but an
 * overdraft on one still costs real money. A bill's change counts for the
 * account its charge came out of, hidden ones aside, as bills never read
 * them. A leak counts for the account it was charged to.
 *
 * A bill paid twice in a cycle is told once, as a charge made twice
 * (doublePaidBills.ts). With `doublesTold` false, as when charges made twice
 * notify no one, the bill's change tells it instead. Without `bills` or
 * `leaks`, those are not read, so a problem reading them never stands in the
 * way of the rest. A caller that lists alerts more than once in a request
 * passes a LeakReader as `leaks`, so the leaks are read once for all of them.
 */
export async function listAlerts(
  db: Db,
  settings: Pick<Settings, 'currency' | 'locale' | 'timeZone'>,
  today: IsoDate,
  accountIds: string[] = [],
  { bills = true, leaks = true, doublesTold = true }: AlertReads = {},
): Promise<AccountAlert[]> {
  const [accounts, charges, nextFees, changes, found] = await Promise.all([
    listAccounts(db),
    recentCharges(db, today),
    readNextFees(db, today),
    bills ? listBillChanges(db, settings.timeZone, today) : [],
    readLeaks(db, today, leaks),
  ])
  const picked = selectAccounts(accounts, accountIds)
  const names = new Map(picked.filter(isShared).map((account) => [account.id, account.name]))
  const format = {
    money: (cents: number) => formatCents(cents, settings.currency, settings.locale),
    date: (date: IsoDate) => shortDate(date, settings.locale),
  }
  const told = found && doublesTold ? withoutDoublePaid(changes, found.doubles, today) : changes
  // Bill changes, then leaks, are the last kinds (ALERT_KINDS), so they go after the rest.
  return [
    ...alertsFor(picked, charges, settings, nextFees),
    ...billChangeAlerts(told, names, format),
    ...(found ? leakAlerts(found, names, format) : []),
  ]
}

/** The leaks as asked for: none, a fresh read, or the read a LeakReader shares. */
function readLeaks(db: Db, today: IsoDate, leaks: boolean | LeakReader) {
  if (leaks === false) return null
  return leaks === true ? listLeaks(db, today) : leaks()
}

/**
 * The alerts for accounts already loaded, as listAlerts works them out. An
 * account the bank no longer shares has none: its balance is an old one, and
 * no new fee on it can arrive.
 */
export function alertsFor(
  accounts: Account[],
  charges: FeeCandidate[],
  { currency, locale }: Pick<Settings, 'currency' | 'locale'>,
  nextFees?: ReadonlyMap<string, NextFee>,
): AccountAlert[] {
  const format = {
    money: (cents: number) => formatCents(cents, currency, locale),
    date: (date: IsoDate) => shortDate(date, locale),
  }
  return accountAlerts(accounts.filter(isShared), charges, format, nextFees)
}

/**
 * The accounts picked by id, in their usual order, or all of them when no ids
 * are given. Ids that match no account (one deleted since it was picked) are
 * ignored; if none match, every account is used, so an old pick never empties
 * the page.
 */
export function selectAccounts<T extends { id: string }>(accounts: T[], ids: string[]): T[] {
  const wanted = new Set(ids)
  const picked = accounts.filter((account) => wanted.has(account.id))
  return picked.length > 0 ? picked : accounts
}

/**
 * Loads the alerts and words their counts for the server log. The line counts
 * balances and fees only, so bills and leaks (about 400 days of history each
 * sync) are not read for it.
 */
export async function alertLogLine(
  db: Db,
  settings: Pick<Settings, 'currency' | 'locale' | 'timeZone'>,
  today: IsoDate,
): Promise<string> {
  const alerts = await listAlerts(db, settings, today, [], { bills: false, leaks: false })
  return alertCountsLine(countAlerts(alerts))
}

/**
 * Remembers the last line logged and passes on only a changed one, so a sync
 * every few minutes does not repeat the same counts in the log.
 */
export function changedLinesOnly(log: (line: string) => void): (line: string) => void {
  let last: string | null = null
  return (line) => {
    if (line === last) return
    last = line
    log(line)
  }
}
