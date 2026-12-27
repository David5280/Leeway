// The Accounts dashboard from stored data: one or several accounts picked by
// the owner, with their balances, money in and out, spending by category,
// recent transactions, alerts and a summary.

import type { Db } from '../db/pool.js'
import { addDays } from '../lib/dates.js'
import { formatCents } from '../lib/money.js'
import { shiftPeriod, type Period } from '../lib/periods.js'
import { periodWord } from '../lib/words.js'
import type { AccountAlert } from './accountAlerts.js'
import { moneyInAndOut } from './accountFlows.js'
import { isShared } from './accountSharing.js'
import { listAccounts, type Account } from './accounts.js'
import {
  accountsSummary,
  combineBalances,
  spendingByCategory,
  type CategorySpending,
  type CombinedBalances,
  type PeriodFlow,
} from './accountViewText.js'
import { alertsFor, readNextFees, recentCharges, selectAccounts } from './alerts.js'
import { currentPeriod, payWindows } from './budgetReport.js'
import { categoryTotalsByRange } from './categoryTotals.js'
import { listCategories } from './categories.js'
import { periodConfig, type Settings } from './settings.js'
import type { SummaryText } from './summaryText.js'
import { listTransactions, transactionFilterSchema, type Transaction } from './transactions.js'

/** Budget periods of money in and out shown, the current one included. */
export const FLOW_PERIODS = 4

/** Transactions listed, newest first. */
export const RECENT_COUNT = 8

export interface AccountsView {
  /**
   * The accounts picked, in the usual order, with any the bank no longer
   * shares (unsharedAt set), which the balances, alerts and summary leave out.
   */
  accounts: Account[]
  /** True when every account is picked, as when none was. */
  allAccounts: boolean
  /** The current budget period; `end` is its last day. */
  period: { start: string; end: string }
  balances: CombinedBalances
  /** Oldest first, ending with the current period so far. */
  flows: PeriodFlow[]
  /** This period, biggest first. */
  spending: CategorySpending[]
  recent: Transaction[]
  alerts: AccountAlert[]
  summary: SummaryText
}

/** The current period and the ones before it, oldest first. */
function recentPeriods(current: Period, settings: Settings): Period[] {
  const config = periodConfig(settings)
  return Array.from({ length: FLOW_PERIODS }, (_, index) =>
    shiftPeriod(current, index - (FLOW_PERIODS - 1), config),
  )
}

/**
 * The Accounts dashboard for the accounts picked by id, or for every account
 * when none are (see selectAccounts for ids that no longer match).
 */
export async function getAccountsView(
  db: Db,
  settings: Settings,
  now: Date,
  accountIds: string[],
): Promise<AccountsView> {
  const { period, today } = currentPeriod(settings, now)
  const allAccounts = await listAccounts(db)
  const accounts = selectAccounts(allAccounts, accountIds)
  const ids = accounts.map((a) => a.id)
  const every = accounts.length === allAccounts.length
  const periods = recentPeriods(period, settings)
  const pay = await payWindows(db, settings, periods, today)
  const ranges = periods.map((p, index) => ({ start: p.start, end: p.end, pay: pay[index]! }))

  // With no accounts there is nothing to read; ANY of an empty list matches nothing anyway.
  const [flows, [totals], categories, recent, charges, nextFees] = await Promise.all([
    moneyInAndOut(db, ranges, settings.includePending, {
      ids,
      every,
    }),
    categoryTotalsByRange(db, [period], settings.includePending, ids),
    listCategories(db),
    ids.length
      ? listTransactions(
          db,
          transactionFilterSchema.parse({ accountIds: ids, limit: RECENT_COUNT }),
        )
      : { transactions: [] },
    recentCharges(db, today),
    readNextFees(db, today),
  ])

  const money = (cents: number) => formatCents(cents, settings.currency, settings.locale)
  // Only a balance the bank still shares is current, so only those add up;
  // money in and out still counts every account's history (unshared.ts).
  const shared = accounts.filter(isShared)
  const unshared = accounts.filter((account) => !isShared(account))
  const balances = combineBalances(shared)
  const spending = spendingByCategory(totals!, categories)
  const alerts = alertsFor(accounts, charges, settings, nextFees)
  const periodFlows = periods.map((p, index) => ({
    start: p.start,
    end: addDays(p.end, -1),
    ...flows[index]!,
  }))
  return {
    accounts,
    allAccounts: every,
    period: { start: period.start, end: addDays(period.end, -1) },
    balances,
    flows: periodFlows,
    spending,
    recent: recent.transactions,
    alerts,
    summary: accountsSummary(
      {
        accounts: shared,
        unshared,
        balances,
        flows: periodFlows,
        spending,
        alerts,
        periodWord: periodWord(settings.period.kind),
      },
      money,
    ),
  }
}
