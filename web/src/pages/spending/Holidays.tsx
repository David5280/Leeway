// Spending's "What the holidays cost": how much more than usual the season
// came to and where it went, then what makes the next one easy. The money is
// spent, so it is said once and without a scold, and it is left out of every
// usual figure on the page. Not there when they cost about the usual, nor
// from three months after them.

import type { UnusualSpending } from '../../../../server/src/domain/unusualSpending'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { SaveForHolidays } from '../../components/SaveForHolidays'

type Cost = NonNullable<UnusualSpending['holidays']>['categories'][number]

export function HolidaysCard() {
  const holidays = useAction('get_unusual_spending').data?.holidays
  if (!holidays) return null
  const { over, extraCents, categories } = holidays
  const most = Math.max(...categories.map((one) => one.spentCents))
  return (
    <Card static="chart" label="What the holidays cost" className="stack-sm">
      <SectionHead icon="calendar" title="What the holidays cost" />
      <p>
        About{' '}
        <b className="warn">
          <Money cents={extraCents} /> more than usual
        </b>
        {over ? '' : ' so far'}. Leeway leaves it out of your usual months.
      </p>
      <p className="row wrap small muted change-key">
        <span className="holiday-usual">What is usual</span>
        <span className="holiday-extra">The extra</span>
      </p>
      <ul className="payoff-rows">
        {categories.map((cost) => (
          <CostRow key={cost.categoryId} cost={cost} most={most} />
        ))}
      </ul>
      {over && <SaveForHolidays button="btn" hint="small muted" />}
    </Card>
  )
}

function CostRow({ cost, most }: { cost: Cost; most: number }) {
  const { name, spentCents, usualCents, extraCents } = cost
  const width = (cents: number) => ({ width: `${(Math.max(0, cents) / most) * 100}%` })
  return (
    <li className="payoff-row">
      <span>{name}</span>
      <Money cents={extraCents} sign="change" tone="neutral" />
      <span className="holiday-bar" aria-hidden="true">
        <span className="holiday-usual" style={width(usualCents)} />
        <span className="holiday-extra" style={width(Math.min(extraCents, spentCents))} />
      </span>
    </li>
  )
}
