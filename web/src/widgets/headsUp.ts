// What "Heads up" lists, worst first: account alerts, banks that stopped
// syncing, budgets, then what is only worth knowing. Shared by the Overview's
// Heads up card and the Alerts page, so both say the same thing once.

import type { LimitWarning } from '../../../server/src/domain/limitPace'
import type { AccountAlert, Budget, Connection } from '../api/client'
import {
  ALERT_LABELS as ACCOUNT_ALERT_LABELS,
  alertKey,
  alertPath,
  alertTone,
} from '../components/AccountAlerts'
import { settingsPath } from '../pages/settings/paths'
import { paths } from '../routes'

export interface HeadsUpItem {
  key: string
  /** Where it came from: an account, a bank, a budget or the transactions. */
  source: 'account' | 'bank' | 'budget' | 'sort'
  tone: 'over' | 'warn' | 'info'
  text: string
  /** A short word for the kind, shown beside it on wider screens. */
  level: string
  to: string
  /** The account alert an account row stands for, which home may hide. */
  alert?: AccountAlert
}

const BUDGET_LABELS: Record<Budget['alerts'][number]['level'], string> = {
  over: 'Over',
  pace: 'Pace',
  warning: 'Warning',
}

/** What Heads up reads from the budget: its alerts and the transactions left to sort. */
export interface HeadsUpBudget {
  alerts: Budget['alerts']
  totals: Pick<Budget['totals'], 'uncategorizedCount' | 'uncategorizedCents'>
}

/** Every heads-up item in the order the owner should read them. */
export function headsUpItems({
  accountAlerts,
  connections,
  limitWarning,
  budget,
  money,
}: {
  accountAlerts: AccountAlert[]
  connections: Pick<
    Connection,
    'id' | 'status' | 'institutionName' | 'liabilities' | 'investments'
  >[]
  /** The paycheck's spending money running short, or spent; null when it lasts. */
  limitWarning: LimitWarning | null
  budget: HeadsUpBudget
  money: (cents: number) => string
}): HeadsUpItem[] {
  const items: HeadsUpItem[] = accountAlerts.map((alert) => ({
    key: alertKey(alert),
    source: 'account',
    tone: alertTone(alert),
    text: alert.message,
    level: ACCOUNT_ALERT_LABELS[alert.kind],
    to: alertPath(alert),
    alert,
  }))
  for (const connection of connections) {
    const text = bankAlertText(connection)
    if (text)
      items.push({
        key: connection.id,
        source: 'bank',
        tone: 'warn',
        text,
        level: 'Bank',
        to: settingsPath('banks'),
      })
    else if (detailsWaiting(connection).length > 0)
      items.push({
        key: `${connection.id}-liabilities`,
        source: 'bank',
        tone: 'info',
        text: shareDetailsText(connection),
        level: 'Bank',
        to: settingsPath('banks'),
      })
  }
  // The spending money as a whole says more than any one category's budget, so it comes first.
  if (limitWarning) {
    items.push({
      key: `spending-${limitWarning.level}`,
      source: 'budget',
      tone: limitWarning.level === 'past' ? 'over' : 'warn',
      text: limitWarning.message,
      level: 'Spending',
      to: paths.spending(),
    })
  }
  for (const alert of budget.alerts) {
    items.push({
      key: `${alert.categoryId}-${alert.level}`,
      source: 'budget',
      tone: alert.level === 'over' ? 'over' : 'warn',
      text: alert.message,
      level: BUDGET_LABELS[alert.level],
      to: paths.category(alert.categoryId),
    })
  }
  const { uncategorizedCount, uncategorizedCents } = budget.totals
  if (uncategorizedCount > 0) {
    items.push({
      key: 'uncategorized',
      source: 'sort',
      tone: 'info',
      text: uncategorizedText(uncategorizedCount, money(uncategorizedCents)),
      level: 'Info',
      to: paths.activity({ category: 'uncategorized' }),
    })
  }
  // Problems come first, whatever they are about; what is only worth knowing follows them.
  const isNews = (item: HeadsUpItem) => item.tone === 'info'
  return [...items.filter((item) => !isNews(item)), ...items.filter(isNews)]
}

/** The card's tint: red when an account is in trouble, amber for a warning, none otherwise. */
export function headsUpTint(items: HeadsUpItem[]): '' | 'over-card' | 'warn-card' {
  const accounts = items.filter((item) => item.source === 'account')
  if (accounts.some((item) => item.tone === 'over')) return 'over-card'
  return accounts.some((item) => item.tone === 'warn') ? 'warn-card' : ''
}

/** "1 transaction ($45) needs a category." or "3 transactions ($90) need a category." */
export function uncategorizedText(count: number, amount: string): string {
  if (count === 1) return `1 transaction (${amount}) needs a category.`
  return `${count} transactions (${amount}) need a category.`
}

/** What to tell the owner about a bank that is not syncing, or null when it is fine. */
export function bankAlertText(connection: Pick<Connection, 'status' | 'institutionName'>) {
  const name = connection.institutionName ?? 'A bank'
  if (connection.status === 'needs_reauth')
    return `${name} needs you to log in again to keep syncing.`
  if (connection.status === 'error') return `${name} stopped syncing. Open Banks to see why.`
  return null
}

/** Details a bank shares only once the owner agreed: card and loan terms, and investments. */
export type SharedDetail = 'liabilities' | 'investments'

/** What each brings in, as the reconnect ask names it. */
const DETAIL_WORDS: Record<SharedDetail, string> = {
  liabilities: 'card due dates, minimums and rates',
  investments: 'investment holdings and gains',
}

/** The details a login shares only after it is reconnected once. */
export function detailsWaiting(
  connection: Pick<Connection, 'liabilities' | 'investments'>,
): SharedDetail[] {
  return (['liabilities', 'investments'] as const).filter(
    (detail) => connection[detail] === 'needs_consent',
  )
}

/**
 * A login linked before Leeway read these details has to be reconnected once
 * to share them; after that the bank is never asked again. Pass `details` to
 * name only those.
 */
export function shareDetailsText(
  connection: Pick<Connection, 'institutionName' | 'liabilities' | 'investments'>,
  details: SharedDetail[] = detailsWaiting(connection),
): string {
  const name = connection.institutionName ?? 'A bank'
  const words = details.map((detail) => DETAIL_WORDS[detail]).join(', and ')
  return `Reconnect ${name} once to bring in ${words}.`
}
