// A year of bank fees nobody has to pay, each kind with what it came to. One
// that still comes says how to stop it; one that has stopped says so. Shows
// nothing in a year with none.

import type { AvoidableFee, FeeKind } from '../../../../server/src/domain/avoidableFees'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'

const FEE: Record<FeeKind, { name: string; stop: string }> = {
  monthly: {
    name: 'Monthly charge',
    stop: 'Close the account, or ask the bank what waives it.',
  },
  late: {
    name: 'Late fees',
    stop: 'Autopay for the minimum ends these, and banks often give one back if you ask.',
  },
  overdraft: {
    name: 'Overdrafts',
    stop: 'Ask the bank to decline a purchase that goes past your balance.',
  },
  atm: { name: 'Other banks’ ATMs', stop: 'Use your own bank’s, or get cash back at a store.' },
  foreign: { name: 'Fees abroad', stop: 'Pay with a card that has no foreign fee.' },
}

export function AvoidableFees() {
  const { data } = useAction('get_avoidable_fees')
  if (!data || data.fees.length === 0) return null
  const { fees, totalCents } = data
  return (
    <section className="hz-block" aria-labelledby="fees">
      <h2 id="fees">
        <span className="hz-tone-owe">
          <Money cents={totalCents} />
        </span>{' '}
        in fees you can skip
      </h2>
      <p className="hz-hint">What your banks charged over the last year, interest aside.</p>
      <ul className="hz-bars">
        {fees.map((fee) => (
          <Fee key={`${fee.kind} ${fee.accountId}`} fee={fee} most={fees[0]!.totalCents} />
        ))}
      </ul>
    </section>
  )
}

function Fee({ fee, most }: { fee: AvoidableFee; most: number }) {
  const { locale } = useApp().settings
  const { kind, accountName, totalCents, count, lastOn, still } = fee
  const { name, stop } = FEE[kind]
  const times = count === 1 ? 'Once' : `${count} times`
  return (
    <li>
      <span>{name}</span>
      <span aria-hidden="true">
        <span
          className={`hz-bar hz-${still ? 'owe' : 'bills'}`}
          style={{ width: `${(totalCents / most) * 100}%` }}
        />
      </span>
      <strong>
        <Money cents={totalCents} />
      </strong>
      <span className="hz-bar-about">
        {times} on {accountName}
        {still ? `. ${stop}` : `, none since ${shortDate(lastOn, locale)}.`}
      </span>
    </li>
  )
}
