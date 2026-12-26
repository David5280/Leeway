// One account in the new look: what it holds or what is owed on it, its
// balance on every day of the past year, and what is spent from it month by
// month. Below is everything else about it, from the very cards its current
// page has.

import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Account } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Shell } from '../../components/Shell'
import { Icon } from '../../components/ui'
import { balanceReference } from '../../lib/accountDetail'
import { accountDetail, isOwed, isShared } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { monthYear } from '../../lib/format'
import { AccountMoney, NoLongerShared, useAccountData } from '../../pages/accounts/AccountMoney'
import { monthOf } from '../../pages/transactions/filters'
import { paths } from '../../routes'
import { Months } from '../activity/Months'
import { amountOf, wayOf } from '../activity/months'
import { Money } from '../../components/design/Money'
import { Cards } from '../Cards'
import '../horizon.css'
import { Problem } from '../Page'
import '../wealth/wealth.css'
import { AccountHeadline } from './AccountHeadline'
import { BalanceLine, type Level } from './BalanceLine'
import { BalanceReadout } from './BalanceReadout'
import { balancesOf, LATELY_DAYS, leastLately, type Balances } from './balances'

export function AccountPage() {
  const { id = '' } = useParams()
  const { data, error } = useAction('list_accounts')
  const account = data?.find((one) => one.id === id)
  if (account) {
    return (
      <Shell>
        <OneAccount key={account.id} account={account} />
      </Shell>
    )
  }
  return (
    <Shell>
      <div className="hz">
        <BackHome />
        {data && (
          <header className="hz-headline">
            <h1>Account not found</h1>
            <p className="hz-why">It may have been deleted, or its bank disconnected.</p>
          </header>
        )}
        {error && !data && (
          <Problem>Leeway couldn’t read your accounts just now. {error.message}</Problem>
        )}
      </div>
    </Shell>
  )
}

const BackHome = () => (
  <p className="hz-back">
    <Link to={paths.home()} className="hz-link">
      <Icon name="back" size={16} /> Home
    </Link>
  </p>
)

function OneAccount({ account }: { account: Account }) {
  const { settings } = useApp()
  const data = useAccountData(account)
  const history = useAction('get_account_history', { accountId: account.id })
  const [day, setDay] = useState<number | null>(null)
  const today = isoDaysAgo(0, settings.timeZone)
  const balances = history.data ? balancesOf(history.data, account.balanceCents, today) : null
  return (
    <>
      <div className="hz">
        <BackHome />
        {isShared(account) ? (
          <div className="hz-view">
            <div className="hz-lead">
              <AccountHeadline account={account} balances={balances} />
              <p className="hz-hint">{accountDetail(account)}</p>
            </div>
            <BalanceReadout account={account} balances={balances} day={day} />
            {balances && (
              <section className="hz-wide" aria-labelledby="past">
                <h2 id="past">The past year</h2>
                <BalanceLine
                  balances={balances}
                  owed={isOwed(account)}
                  level={levelOf(account, balances, data.goals)}
                  day={day}
                  onDay={setDay}
                />
              </section>
            )}
          </div>
        ) : (
          <header className="hz-headline">
            <h1>{account.name} is no longer shared</h1>
            <p className="hz-why">{accountDetail(account)}</p>
          </header>
        )}
        <SpentFromHere account={account} />
      </div>
      <Cards title="Everything about it">
        {!isShared(account) && <NoLongerShared account={account} />}
        <AccountMoney account={account} {...data} />
      </Cards>
    </>
  )
}

/** The level worth seeing beside the balance, for the kind of account it is. */
function levelOf(
  account: Account,
  balances: Balances,
  goals: Parameters<typeof balanceReference>[1],
): Level | null {
  if (account.kind === 'checking') {
    const least = leastLately(balances)
    if (!least || least.cents <= 0) return null
    return { cents: least.cents, name: `Least in ${LATELY_DAYS} days`, fromDay: least.fromDay }
  }
  const reference = balanceReference(account, goals)
  return reference && { cents: reference.cents, name: reference.label, fromDay: 0 }
}

/** What is spent from the account each month, or what comes in where nothing is spent. */
function SpentFromHere({ account }: { account: Account }) {
  const { locale } = useApp().settings
  const { data: totals } = useAction('get_transaction_totals', { accountId: account.id })
  // Savings and investments move money without spending any, so they have no months to show.
  if (!totals?.averageMonth) return null
  const way = wayOf(totals)
  return (
    <div className="hz-view">
      <div className="hz-lead">
        <h2>{way === 'income' ? 'What comes in here' : 'What is spent from here'}</h2>
        <p className="hz-why">
          About{' '}
          <strong>
            <Money cents={amountOf(totals.averageMonth, way)} /> a month
          </strong>
          , with moves between your own accounts left out.
        </p>
      </div>
      <Months totals={totals} opensOn={null}>
        {(month) => (
          <Link
            to={paths.activity({ account: account.id, range: monthOf(month) })}
            className="hz-link"
          >
            See all of {monthYear(month, locale)}
          </Link>
        )}
      </Months>
    </div>
  )
}
