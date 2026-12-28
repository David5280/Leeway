// The costs worth shopping around for, in both looks: what each comes to, how
// its price moved, what a tenth off is, and every payment of about the past
// year as a bar. Each look passes the classes it words them in.

import { useApp } from '../lib/app'
import { monthYear } from '../lib/format'
import { ownChangeText, percentMoved, type ShopCost } from '../lib/shopping'
import { Money } from './design/Money'

export interface ShopClasses {
  hint: string
  dearer: string
  cheaper: string
}

/** Why it is worth an hour, and how to go about it. */
export const SHOP_HOW =
  'Another company may charge less for the same thing, and a quote is free. Compare the same cover or speed, then ask yours to match it.'

export function ShopRows({ costs, classes }: { costs: ShopCost[]; classes: ShopClasses }) {
  return (
    <ul className="shop-rows">
      {costs.map((cost) => (
        <CostRow key={cost.key} cost={cost} classes={classes} />
      ))}
    </ul>
  )
}

function CostRow({ cost, classes }: { cost: ShopCost; classes: ShopClasses }) {
  const { name, monthlyCents, yearlyCents } = cost
  return (
    <li>
      <div>
        <p className="shop-name">
          <span>{name}</span>{' '}
          <strong>
            <Money cents={monthlyCents} /> a month
          </strong>
        </p>
        <PriceMoved cost={cost} classes={classes} />
        <p className={classes.hint}>
          <Money cents={yearlyCents} /> a year, so 10% off is <Money cents={yearlyCents / 10} />.
        </p>
      </div>
      <Payments cost={cost} />
    </li>
  )
}

/** "50% more than about a year ago, $1,200 more a year"; nothing when that was not seen. */
function PriceMoved({
  cost: { kind, monthlyCents, beforeMonthlyCents },
  classes,
}: {
  cost: ShopCost
  classes: ShopClasses
}) {
  if (beforeMonthlyCents === null) return null
  const percent = percentMoved(beforeMonthlyCents, monthlyCents)
  if (percent === 0) return <p>About what it was a year ago.</p>
  const way = percent > 0 ? 'more' : 'less'
  return (
    <p>
      <strong className={percent > 0 ? classes.dearer : classes.cheaper}>
        {Math.abs(percent)}% {way} than about a year ago
      </strong>
      , <Money cents={Math.abs(monthlyCents - beforeMonthlyCents) * 12} /> {way} a year.
      {percent > 0 && ` ${ownChangeText(kind)}`}
    </p>
  )
}

/** Each payment as a bar on one scale; the words beside them say what they show. */
function Payments({ cost: { payments } }: { cost: ShopCost }) {
  const { locale } = useApp().settings
  const most = Math.max(...payments.map((one) => one.amountCents))
  return (
    <div aria-hidden="true">
      <div className="price-run">
        {payments.map(({ date, amountCents }, i) => (
          <span key={`${date} ${i}`} style={{ height: `${(amountCents / most) * 100}%` }} />
        ))}
      </div>
      <small className="price-ends">
        <span>{monthYear(payments[0]!.date, locale)}</span>
        <span>{monthYear(payments.at(-1)!.date, locale)}</span>
      </small>
    </div>
  )
}
