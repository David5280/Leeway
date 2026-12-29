// Spending's "Why it changed": the last ordinary weeks beside as many before,
// category by category, told apart by what an owner can do about each: buying
// more often is a habit to choose about, and a dearer purchase a reason to
// shop around. A row opens its category. Not there until both stretches are
// known and something moved.

import { Link } from 'react-router-dom'
import type { SpendingDriver, SpendingDrivers } from '../../../../server/src/domain/spendingDrivers'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { DriverWords } from '../../components/DriverWords'
import { changeBars, reachOf, SAME_CENTS } from '../../lib/spendingChange'
import { paths } from '../../routes'

export function WhyChangedCard() {
  const change = useAction('get_spending_drivers').data?.change
  if (!change || change.drivers.length === 0) return null
  const weeks = change.days / 7
  const reach = reachOf(change.drivers)
  return (
    <Card static="chart" label="Why it changed" className="stack-sm">
      <SectionHead icon="pace" title="Why it changed" />
      <p>
        <InAll cents={change.changeCents} />
      </p>
      <p className="small muted">
        The last {weeks} ordinary weeks beside the {weeks} before. Bills, the holidays and one-offs
        aside.
      </p>
      <p className="row wrap small muted change-key">
        <span className="change-often">How often</span>
        <span className="change-price">What each costs</span>
        <span>Right of the line is more, left is less</span>
      </p>
      <ul className="tag-rows">
        {change.drivers.map((driver) => (
          <li key={driver.categoryId}>
            <Row driver={driver} days={change.days} reach={reach} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

function InAll({ cents }: { cents: SpendingDrivers['changeCents'] }) {
  if (Math.abs(cents) < SAME_CENTS) return <>Everyday spending holds steady, but parts moved.</>
  const up = cents > 0
  return (
    <>
      Everyday spending is {up ? 'up' : 'down'}{' '}
      <b className={up ? 'warn' : 'good'}>
        <Money cents={Math.abs(cents)} /> a month
      </b>
      .
    </>
  )
}

function Row({ driver, days, reach }: { driver: SpendingDriver; days: number; reach: number }) {
  const side = (way: 1 | -1) =>
    changeBars(driver, way, reach).map(({ why, widthPercent }) => (
      <span key={why} className={`change-${why}`} style={{ width: `${widthPercent}%` }} />
    ))
  return (
    <Link className="stack-sm merchant-row tag-row" to={paths.category(driver.categoryId)}>
      <span className="row-between">
        <span className="ellipsis">{driver.name}</span>
        <Money cents={driver.changeCents} sign="change" tone="neutral" />
      </span>
      {/* The words under it say what the bars show. */}
      <span className="change-lane" aria-hidden="true">
        <span>{side(-1)}</span>
        <span>{side(1)}</span>
      </span>
      <span className="small muted">
        <DriverWords driver={driver} days={days} />
      </span>
    </Link>
  )
}
