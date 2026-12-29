// How long the money would last if pay stopped (lasting.ts): a bar for what
// there is now, one once today's card payments are made, and one with the
// emergency fund full. Each is solid for as long as living as usual lasts,
// and fainter for what paying only the musts adds.

import type { ReactNode } from 'react'
import { addMonths } from '../../../../server/src/lib/dates'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import type { Horizon } from '../outcome'
import { between, lasting, noPay, type NoPay as Read, type Standing } from './lasting'

export function NoPay({ today, ahead }: { today: string; ahead: NonNullable<Horizon['ahead']> }) {
  const fund = useAction('get_emergency_fund').data
  const accounts = useAction('list_accounts').data
  const read = fund && accounts ? noPay(ahead, fund, accounts) : null
  if (!read) return null
  const now = read.standings[0]!
  const longest = Math.max(...read.standings.map((one) => one.leastDays))
  return (
    <section className="hz-usual-month" aria-labelledby="no-pay">
      <div>
        <h2 id="no-pay">If your pay stopped</h2>
        <p className="hz-usual-said">
          Your cash would last <strong>{lasting(now.usualDays)}</strong> living as usual, or{' '}
          <strong>{lasting(now.leastDays)}</strong> paying only what you have to.
        </p>
        <p className="hz-hint">
          Solid is living as usual, and fainter is only the musts: essentials, bills and card
          minimums, about <Money cents={read.leastCents} /> a month. An estimate, with no
          unemployment pay in it.
        </p>
      </div>
      <ul className="hz-lasts">
        {read.standings.map((one) => (
          <Lasts
            key={one.at}
            one={one}
            longest={longest}
            name={<Name of={one} {...{ read, today }} />}
          />
        ))}
      </ul>
    </section>
  )
}

function Name({ of: { at }, read, today }: { of: Standing; read: Read; today: string }) {
  const { settings } = useApp()
  if (at === 'now') return 'Your cash today'
  if (at === 'paid') return 'After paying the cards today'
  const full = monthYear(addMonths(today, read.fullIn!), settings.locale)
  return `Emergency fund full, around ${full}`
}

function Lasts({ one, longest, name }: { one: Standing; longest: number; name: ReactNode }) {
  const wide = (days: number) => ({ width: `${(days / longest) * 100}%` })
  return (
    <li>
      <span>
        {name}, <Money cents={one.cents} />
      </span>
      <strong>{between(one.usualDays, one.leastDays)}</strong>
      <span className="hz-lasting hz-save" aria-hidden="true">
        <span className="hz-bar" style={wide(one.usualDays)} />
        <span className="hz-bar hz-longer" style={wide(one.leastDays - one.usualDays)} />
      </span>
    </li>
  )
}
