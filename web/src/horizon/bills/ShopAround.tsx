// "Worth shopping around": insurance, internet and phone, each with every
// payment of about the past year drawn as a bar, how its price moved, and what
// a tenth off would come to. Not there while none of them is paid.

import { useId } from 'react'
import type { Output } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { percentMoved } from './shopping'

type Cost = Output<'get_shop_around'>[number]

/** What of the owner's own can be behind a rise: the bank shows the price and never why. */
const OWN_REASON: Record<Cost['kind'], string> = {
  insurance: 'a different car or more cover',
  internet: 'a faster plan',
  phone: 'another line or a new phone',
}

export function ShopAround() {
  const costs = useAction('get_shop_around').data ?? []
  const title = useId()
  if (costs.length === 0) return null
  return (
    <section className="hz-wide" aria-labelledby={title}>
      <h2 id={title}>Worth shopping around</h2>
      <p className="hz-hint">
        Another company may charge less for the same thing, and a quote is free. Compare the same
        cover or speed, then ask yours to match it.
      </p>
      <ul className="hz-quotes">
        {costs.map((cost) => (
          <CostRow key={cost.key} cost={cost} />
        ))}
      </ul>
    </section>
  )
}

function CostRow({ cost }: { cost: Cost }) {
  const { name, monthlyCents, yearlyCents } = cost
  return (
    <li>
      <div>
        <p className="hz-quote-name">
          <span>{name}</span>{' '}
          <strong>
            <Money cents={monthlyCents} /> a month
          </strong>
        </p>
        <PriceMoved cost={cost} />
        <p className="hz-hint">
          <Money cents={yearlyCents} /> a year, so 10% off is <Money cents={yearlyCents / 10} />.
        </p>
      </div>
      <Payments cost={cost} />
    </li>
  )
}

/** "50% more than about a year ago, $1,200 more a year"; nothing when that was not seen. */
function PriceMoved({ cost: { kind, monthlyCents, beforeMonthlyCents } }: { cost: Cost }) {
  if (beforeMonthlyCents === null) return null
  const percent = percentMoved(beforeMonthlyCents, monthlyCents)
  if (percent === 0) return <p>About what it was a year ago.</p>
  const way = percent > 0 ? 'more' : 'less'
  return (
    <p>
      <strong className={percent > 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
        {Math.abs(percent)}% {way} than about a year ago
      </strong>
      , <Money cents={Math.abs(monthlyCents - beforeMonthlyCents) * 12} /> {way} a year.
      {percent > 0 && ` Part of that can be a change you made, like ${OWN_REASON[kind]}.`}
    </p>
  )
}

/** Each payment as a bar on one scale; the words beside them say what they show. */
function Payments({ cost: { payments } }: { cost: Cost }) {
  const { locale } = useApp().settings
  const most = Math.max(...payments.map((one) => one.amountCents))
  return (
    <div aria-hidden="true">
      <div className="hz-price-run">
        {payments.map(({ date, amountCents }, i) => (
          <span key={`${date} ${i}`} style={{ height: `${(amountCents / most) * 100}%` }} />
        ))}
      </div>
      <small className="hz-price-ends">
        <span>{monthYear(payments[0]!.date, locale)}</span>
        <span>{monthYear(payments.at(-1)!.date, locale)}</span>
      </small>
    </div>
  )
}
