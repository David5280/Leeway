// An account's answer in one sentence: what it holds or what is owed on it,
// how that has changed, and the one thing worth knowing about its kind. For a
// card that is what carrying the balance costs, and for checking it is the
// money that has not been needed lately, or how close it came to running out.

import type { ReactNode } from 'react'
import type { Account } from '../../api/client'
import { Money } from '../../components/design/Money'
import { cardInterest, chargesNoInterest, isOwed, overdrawn } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { daysBetween } from '../../lib/dates'
import { monthYear, shortDate } from '../../lib/format'
import { changeSince, LATELY_DAYS, leastLately, type Balances } from './balances'

/** Checking that never went under this has money sitting still; less is only a small cushion. */
const SITTING_CENTS = 50_000
/** Past this many days back, a month says when better than a day does. */
const MONTHS_AGO_DAYS = 60

export function AccountHeadline({
  account,
  balances,
}: {
  account: Account
  balances: Balances | null
}) {
  return (
    <header className="hz-headline">
      <h1>
        <Title account={account} />
      </h1>
      <p className="hz-why">
        {balances && <Changed balances={balances} owed={isOwed(account)} />}{' '}
        {account.type === 'credit' && <Costs account={account} />}
        {account.kind === 'checking' && balances && <Lately balances={balances} />}
      </p>
    </header>
  )
}

function Title({ account }: { account: Account }): ReactNode {
  const { name, balanceCents } = account
  if (balanceCents === null) return <>{name} has no balance yet</>
  if (isOwed(account)) {
    if (balanceCents === 0) return <>Nothing is owed on {name}</>
    // An overpaid card: the bank owes the owner.
    if (balanceCents < 0) {
      return (
        <>
          {name} owes you <Amount cents={-balanceCents} tone="save" />
        </>
      )
    }
    return (
      <>
        You owe <Amount cents={balanceCents} tone="owe" /> on {name}
      </>
    )
  }
  if (overdrawn(account)) {
    return (
      <>
        {name} is overdrawn by <Amount cents={-balanceCents} tone="owe" />
      </>
    )
  }
  return (
    <>
      {name} holds <Amount cents={balanceCents} tone="save" />
    </>
  )
}

const Amount = ({ cents, tone }: { cents: number; tone: 'save' | 'owe' }) => (
  <span className={`hz-tone-${tone}`}>
    <Money cents={cents} />
  </span>
)

/** "$600 more than in Dec 2025." */
function Changed({ balances, owed }: { balances: Balances; owed: boolean }) {
  const { locale } = useApp().settings
  const { from, cents } = changeSince(balances)
  const today = balances.points.at(-1)!.date
  const then =
    daysBetween(from, today) > MONTHS_AGO_DAYS
      ? `in ${monthYear(from, locale)}`
      : `on ${shortDate(from, locale)}`
  if (cents === 0) return <>The same as {then}.</>
  // More held is good news, and more owed is not.
  const good = cents > 0 !== owed
  return (
    <>
      That is{' '}
      <strong className={good ? 'hz-tone-save' : 'hz-tone-owe'}>
        <Money cents={Math.abs(cents)} /> {cents > 0 ? 'more' : 'less'}
      </strong>{' '}
      than {then}.
    </>
  )
}

/** What a card's balance costs, once its rate is known. */
function Costs({ account }: { account: Account }) {
  const card = cardInterest(account)
  if (!card || card.aprPercent === null) return null
  if (card.aprPercent === 0) return <>It charges no interest, at 0%.</>
  if (chargesNoInterest(account)) {
    return <>It charges no interest while each statement is paid in full.</>
  }
  return (
    <>
      Carrying it costs about{' '}
      <strong>
        <Money cents={card.monthlyInterestCents} /> a month
      </strong>{' '}
      in interest.
    </>
  )
}

/** Checking money that was never needed lately, or how low it went. */
function Lately({ balances }: { balances: Balances }) {
  const { locale } = useApp().settings
  const least = leastLately(balances)
  if (!least) return null
  if (least.cents >= SITTING_CENTS) {
    return (
      <>
        It never went under{' '}
        <strong>
          <Money cents={least.cents} />
        </strong>{' '}
        in {LATELY_DAYS} days, so that much has been sitting still.
      </>
    )
  }
  return (
    <>
      Its lowest in {LATELY_DAYS} days was{' '}
      <strong>
        <Money cents={least.cents} />
      </strong>
      , on {shortDate(least.date, locale)}.
    </>
  )
}
