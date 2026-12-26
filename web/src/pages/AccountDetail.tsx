// One account's own page (/accounts/:id), from the most general to the most
// detail: its balance and the math behind it (or, for one the bank no longer
// shares, when it was last read and the ways on), then everything else about
// it (accounts/AccountMoney.tsx), with the balance over the last 30 days
// against where it should be.

import { useParams } from 'react-router-dom'
import type { Account, Goal, Transaction } from '../api/client'
import { useAction } from '../api/hooks'
import { LineChart } from '../components/charts/LineChart'
import { Card } from '../components/design/Card'
import { HeroFigure } from '../components/design/HeroFigure'
import { SectionHead } from '../components/design/SectionHead'
import { Shell } from '../components/Shell'
import { Icon, LoadingOrError } from '../components/ui'
import { kindIcon } from '../lib/accountCards'
import { balanceReference } from '../lib/accountDetail'
import { accountDetail, isOwed, isShared, overdrawn } from '../lib/accounts'
import { useApp } from '../lib/app'
import { isoDaysAgo } from '../lib/dates'
import { trendDescription } from '../lib/drill'
import { accountDrill, balanceTrend } from '../lib/drills/accounts'
import { shortDate } from '../lib/format'
import { AccountMoney, NoLongerShared, useAccountData } from './accounts/AccountMoney'
import { paths } from '../routes'
import { BackLink } from '../components/BackLink'

export function AccountDetail() {
  const { id = '' } = useParams()
  const accounts = useAction('list_accounts')
  const account = accounts.data?.find((one) => one.id === id)
  return (
    <Shell>
      <BackLink to={paths.home()} label="Home" />
      {account && <DetailBody account={account} />}
      {accounts.data && !account && (
        <>
          <h1>Account not found</h1>
          <p className="empty">It may have been deleted, or its bank disconnected.</p>
        </>
      )}
      {!accounts.data && <LoadingOrError error={accounts.error} />}
    </Shell>
  )
}

function DetailBody({ account }: { account: Account }) {
  const data = useAccountData(account)
  const { view } = data
  const { settings } = useApp()
  const today = isoDaysAgo(0, settings.timeZone)
  const lines = useAction('list_recent_balances')
  const balances = lines.data?.find((one) => one.accountId === account.id)?.balancesCents ?? []
  return (
    <>
      <div className="page-head">
        <h1 className="page-title">
          <Icon name={kindIcon(account.kind)} size={22} />
          <span className="acct-title">{account.name}</span>
        </h1>
      </div>
      <p className="muted page-sub">{accountDetail(account)}</p>
      {isShared(account) ? (
        <BalanceHero
          account={account}
          balances={balances}
          today={today}
          goals={data.goals}
          recent={view.data?.recent ?? []}
        />
      ) : (
        <NoLongerShared account={account} />
      )}
      <AccountMoney account={account} {...data}>
        {/* An unshared balance stopped changing, so its line would only run flat to today. */}
        {isShared(account) && (
          <BalanceChart account={account} balances={balances} today={today} goals={data.goals} />
        )}
      </AccountMoney>
    </>
  )
}

/** The balance as the hero figure, against its own average, opening the math behind it. */
function BalanceHero({
  account,
  balances,
  today,
  goals,
  recent,
}: {
  account: Account
  balances: readonly number[]
  today: string
  goals: readonly Goal[]
  recent: readonly Transaction[]
}) {
  const { settings } = useApp()
  const drill = accountDrill(account, {
    balances,
    recent,
    today,
    reference: balanceReference(account, goals),
    date: (iso) => shortDate(iso, settings.locale),
  })
  return (
    <Card drill={drill} label={`${account.name} balance`} className="hero stack">
      <HeroFigure
        label={heroLabel(account)}
        cents={Math.abs(account.balanceCents ?? 0)}
        precision="cents"
        tone={overdrawn(account) ? 'problem' : undefined}
        usual={drill.usual}
      />
    </Card>
  )
}

/** The last 30 days of balances, with a level for where the balance should be. */
function BalanceChart({
  account,
  balances,
  today,
  goals,
}: {
  account: Account
  balances: readonly number[]
  today: string
  goals: readonly Goal[]
}) {
  const { money } = useApp()
  const trend = balanceTrend(balances, today, account.name, balanceReference(account, goals))
  if (!trend) return null
  return (
    <Card static="chart" label="Balance over time" className="stack-sm">
      <SectionHead icon="growth" title={trend.label} />
      <LineChart
        points={trend.points}
        label={trend.label}
        description={trendDescription(trend, money)}
        reference={trend.reference}
      />
    </Card>
  )
}

/** What the hero figure is: a balance, what is owed, or how far overdrawn. */
function heroLabel(account: Account): string {
  if (overdrawn(account)) return 'Overdrawn by'
  return isOwed(account) ? 'Owed' : 'Balance'
}
