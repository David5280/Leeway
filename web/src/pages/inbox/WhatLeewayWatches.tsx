// The foot of the Inbox: what Leeway watches for, one line each, with the
// thresholds read from the server's own rules so the words never drift from
// what it checks, and where each account's warning is set.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DEFAULT_LOW_BALANCE_CENTS, FEE_DAYS } from '../../../../server/src/domain/accountAlerts'
import { BILL_CHANGE_THRESHOLD } from '../../../../server/src/domain/billAmountChange'
import { DUPLICATE_DAYS } from '../../../../server/src/domain/leaks/duplicates'
import { PRICE_RISE } from '../../../../server/src/domain/leaks/priceRises'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { settingsPath } from '../settings/paths'

/** How much a price has to move to be worth saying: "10% and $3". */
function AtLeast({ share, cents }: { share: number; cents: number }) {
  return (
    <>
      {share * 100}% and <Money cents={cents} />
    </>
  )
}

/** Everything watched, by name, with when each one speaks up. */
const WATCHED: readonly { name: string; when: ReactNode }[] = [
  {
    name: 'Low balance',
    when: (
      <>
        Checking under <Money cents={DEFAULT_LOW_BALANCE_CENTS} />, or the amount you set
      </>
    ),
  },
  { name: 'Overdrawn', when: 'Checking or savings below zero' },
  { name: 'Over the limit', when: 'A card past its credit limit' },
  { name: 'Bank fees', when: `Overdraft fees in the last ${FEE_DAYS} days` },
  {
    name: 'Bill changes',
    when: (
      <>
        Off its usual amount by <AtLeast {...BILL_CHANGE_THRESHOLD} />, until you dismiss it or it
        repeats
      </>
    ),
  },
  {
    name: 'Price rises',
    when: (
      <>
        A repeating charge, not yet a bill, up <AtLeast {...PRICE_RISE} />. Yearly ones are left out
      </>
    ),
  },
  {
    name: 'Charged twice',
    when: `The same amount at one place within ${DUPLICATE_DAYS} days, unless you buy there often`,
  },
]

export function WhatLeewayWatches() {
  return (
    <Card static="words" label="About alerts" className="stack-sm">
      <h2>What Leeway watches</h2>
      <dl className="watched small">
        {WATCHED.map(({ name, when }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{when}</dd>
          </div>
        ))}
      </dl>
      <p className="small muted">
        Checked at every sync. Set each account&apos;s warning in{' '}
        <Link to={settingsPath('accounts')}>Settings, then Accounts</Link>.
      </p>
    </Card>
  )
}
