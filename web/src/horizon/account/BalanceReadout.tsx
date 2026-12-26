// How an account stood on the day looked at along its line.

import type { Account } from '../../api/client'
import { isOwed } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { addDays } from '../../lib/dates'
import { longDate } from '../../lib/format'
import { Figure, Standing } from '../Standing'
import { pointOn } from '../wealth/behind'
import type { Balances } from './balances'

export function BalanceReadout({
  account,
  balances,
  day,
}: {
  account: Account
  balances: Balances | null
  /** The day looked at, counted from the first; null for today. */
  day: number | null
}) {
  if (balances && day !== null && day < balances.days.at(-1)!) {
    return <OnDay account={account} balances={balances} day={day} />
  }
  return (
    <Standing
      title="Today"
      note={
        balances ? 'Move along the line to see any day.' : 'Its days show here as Leeway sees them.'
      }
    >
      <Figure name={isOwed(account) ? 'Owed' : 'Holds'} cents={account.balanceCents ?? 0} />
      <Spare account={account} />
    </Standing>
  )
}

/** What can still be used: credit left on a card, or what is available once pending charges settle. */
function Spare({
  account: { type, balanceCents, availableCents, creditLimitCents },
}: {
  account: Account
}) {
  if (type === 'credit') {
    if (creditLimitCents === null) return null
    return <Figure name="Credit left" cents={creditLimitCents - (balanceCents ?? 0)} />
  }
  if (availableCents === null || availableCents === balanceCents) return null
  return <Figure name="Available" cents={availableCents} />
}

function OnDay({ account, balances, day }: { account: Account; balances: Balances; day: number }) {
  const { locale } = useApp().settings
  const { points, days, estimatedBefore } = balances
  const point = points[pointOn(balances, day)]!
  const since = points.at(-1)!.balanceCents - point.balanceCents
  const date = addDays(points[0]!.date, day)
  const good = since > 0 !== isOwed(account)
  return (
    <Standing
      title={longDate(date, locale)}
      note={
        estimatedBefore && date < estimatedBefore
          ? 'Worked out from its transactions.'
          : `${days.at(-1)! - day} days ago.`
      }
    >
      <Figure name={isOwed(account) ? 'Owed' : 'Held'} cents={point.balanceCents} />
      {since !== 0 && (
        <Figure
          name={since > 0 ? 'More now' : 'Less now'}
          cents={Math.abs(since)}
          tone={good ? 'hz-tone-save' : 'hz-tone-owe'}
        />
      )}
    </Standing>
  )
}
