// Everything about one account but its balance, for its current page and the
// rebuilt one: alerts, what its bank says about it, what it holds, what a
// card's balance costs in interest (or a way to add its APR), the summary,
// money in and out, the bills, repeating charges and fees paid from it, its
// goals, then recent activity. Each card shows only when it has something.

import type { ReactNode } from 'react'
import type { Account } from '../../api/client'
import { useAction } from '../../api/hooks'
import { AlertsCard } from '../../components/AccountAlerts'
import { ShareDetailsPrompt } from '../../components/bank/ShareDetailsPrompt'
import { UnsharedAccount } from '../../components/bank/UnsharedAccount'
import { Card } from '../../components/design/Card'
import { LoadingOrError } from '../../components/ui'
import { goalsOn } from '../../lib/accountCards'
import {
  billsPaidFrom,
  feesCharged,
  recurringFrom,
  summaryBesideAlerts,
} from '../../lib/accountDetail'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { BankDetailsCard } from './BankDetailsCard'
import { InterestCard } from './CardInterest'
import { BillsCard, FeesCard, GoalsCard, RecurringCard } from './DetailLists'
import { HoldingsCards } from './HoldingsCard'
import { RecentCard, SummaryCard, ViewBreakdowns } from './ViewParts'

/** Transactions read to find this account's bills, repeating charges and fees. */
const HISTORY_DAYS = 90

/** Everything the page reads about one account; each part is empty until it arrives. */
export function useAccountData(account: Account) {
  const { settings } = useApp()
  const goals = useAction('list_goals')
  const view = useAction('summarize_accounts', { accountIds: [account.id] })
  const bills = useAction('list_bills')
  const recurring = useAction('find_recurring')
  const history = useAction('list_transactions', {
    accountId: account.id,
    start: isoDaysAgo(HISTORY_DAYS, settings.timeZone),
    limit: 500,
  })
  return {
    charges: history.data?.transactions ?? [],
    goals: goalsOn(account, goals.data ?? []),
    view,
    bills: bills.data?.bills ?? [],
    recurring: recurring.data ?? [],
  }
}

export function AccountMoney({
  account,
  view,
  charges,
  bills,
  recurring,
  goals,
  children,
}: ReturnType<typeof useAccountData> & {
  account: Account
  /** What goes between the summary and money in and out. */
  children?: ReactNode
}) {
  return (
    <>
      <AlertsCard alerts={view.data?.alerts ?? []} label="Alerts for this account" />
      <BankDetailsCard account={account} />
      {/* Until its bank shares them, a card's or loan's page asks for the reconnect that does. */}
      {!account.bankDetails && (account.type === 'credit' || account.type === 'loan') && (
        <ShareDetailsPrompt detail="liabilities" connectionIds={[account.connectionId]} />
      )}
      {account.type === 'investment' && <HoldingsCards account={account} />}
      <InterestCard account={account} />
      {view.data ? (
        <SummaryCard summary={summaryBesideAlerts(view.data.summary, view.data.alerts)} />
      ) : (
        <LoadingOrError error={view.error} />
      )}
      {children}
      {view.data && <ViewBreakdowns view={view.data} />}
      <BillsCard bills={billsPaidFrom(bills, charges)} />
      <RecurringCard series={recurringFrom(recurring, charges)} />
      <FeesCard fees={feesCharged(charges)} accountId={account.id} />
      <GoalsCard goals={goals} />
      {view.data && <RecentCard recent={view.data.recent} />}
    </>
  )
}

/**
 * In place of the balance, for an account the bank no longer shares: its old
 * balance is never shown as if it were current, and it counts in no total.
 */
export function NoLongerShared({ account }: { account: Account }) {
  return (
    <Card static="form" label="No longer shared" className="stack-sm">
      <p className="small muted">
        Left out of every total, since the bank no longer updates it. Its past transactions still
        count.
      </p>
      <UnsharedAccount account={account} />
    </Card>
  )
}
